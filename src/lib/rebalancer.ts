import { buildMatchGroup, matchTrips } from "./matcher.ts";
import { optimizeCabPoolRoute, optimizeCarpoolRoute } from "./routing.ts";
import type { MatchGroup, RebalanceAction, RebalanceEvent, Trip } from "./types.ts";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

export function cancelAndRebalance(
  tripId: string,
  trips: Trip[],
  groups: MatchGroup[],
  nextGroupNum: number,
  eventNum: number
): { groups: MatchGroup[]; event: RebalanceEvent; nextGroupNum: number } {
  const tripsById = new Map<string, Trip>(trips.map((t) => [t.id, t]));
  const target = tripsById.get(tripId);
  if (!target) {
    throw new NotFoundError(`Trip '${tripId}' not found.`);
  }
  if (target.status === "cancelled") {
    throw new ConflictError(`Trip '${tripId}' is already cancelled.`);
  }

  const oldGroupId = target.group_id;
  target.status = "cancelled";
  target.group_id = null;
  target.unmatched_reason = null;

  const actions: RebalanceAction[] = [
    {
      trip_id: target.id,
      student_name: target.student_name,
      action: "cancelled",
      from_group_id: oldGroupId,
      to_group_id: null,
      detail: `${target.student_name} (${target.role}) cancelled their trip.`,
    },
  ];

  const reassignedIds: string[] = [];
  const fallbackGroupIds: string[] = [];
  const unmatchedIds: string[] = [];
  let updatedGroups: MatchGroup[] = structuredClone(groups);
  const eventId = `reb-${String(eventNum).padStart(3, "0")}`;
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  if (!oldGroupId) {
    return {
      groups: updatedGroups,
      nextGroupNum,
      event: {
        event_id: eventId,
        timestamp,
        cancelled_trip_id: target.id,
        cancelled_student_name: target.student_name,
        cancelled_role: target.role,
        summary: `${target.student_name} cancelled an unmatched trip; active groups unchanged.`,
        actions,
        reassigned_trip_ids: [],
        fallback_group_ids: [],
        unmatched_trip_ids: [],
      },
    };
  }

  const oldGroup = updatedGroups.find((g) => g.group_id === oldGroupId);
  if (!oldGroup) {
    const res = matchTrips(trips, updatedGroups, true, nextGroupNum);
    return {
      groups: res.groups,
      nextGroupNum: res.nextGroupNum,
      event: {
        event_id: eventId,
        timestamp,
        cancelled_trip_id: target.id,
        cancelled_student_name: target.student_name,
        cancelled_role: target.role,
        summary: `${target.student_name} cancelled trip ${target.id}.`,
        actions,
        reassigned_trip_ids: [],
        fallback_group_ids: [],
        unmatched_trip_ids: [],
      },
    };
  }

  const preExistingGroupIds = new Set(
    updatedGroups.filter((g) => g.group_id !== oldGroupId).map((g) => g.group_id)
  );

  // Driver cancellation: dissolve carpool and prioritize stranded riders
  if (target.role === "driver" && oldGroup.driver_trip_id === target.id) {
    const displacedIds = [...oldGroup.rider_trip_ids];
    updatedGroups = updatedGroups.filter((g) => g.group_id !== oldGroupId);

    for (const rid of displacedIds) {
      const rTrip = tripsById.get(rid)!;
      if (rTrip.status !== "cancelled") {
        rTrip.status = "needs_rebalance";
        rTrip.group_id = null;
        rTrip.unmatched_reason = null;
      }
    }

    const res = matchTrips(trips, updatedGroups, true, nextGroupNum);
    updatedGroups = res.groups;
    nextGroupNum = res.nextGroupNum;

    const groupsById = new Map(updatedGroups.map((g) => [g.group_id, g]));
    for (const rid of displacedIds) {
      const rTrip = tripsById.get(rid)!;
      if (rTrip.status === "matched" && rTrip.group_id) {
        reassignedIds.push(rid);
        const destGrp = groupsById.get(rTrip.group_id)!;
        if (preExistingGroupIds.has(destGrp.group_id)) {
          actions.push({
            trip_id: rid,
            student_name: rTrip.student_name,
            action: "moved",
            from_group_id: oldGroupId,
            to_group_id: destGrp.group_id,
            detail: `Moved ${rTrip.student_name} into existing ${destGrp.mode} ${destGrp.group_id}.`,
          });
        } else {
          if (!fallbackGroupIds.includes(destGrp.group_id)) {
            fallbackGroupIds.push(destGrp.group_id);
          }
          actions.push({
            trip_id: rid,
            student_name: rTrip.student_name,
            action: "formed_cab_pool",
            from_group_id: oldGroupId,
            to_group_id: destGrp.group_id,
            detail: `Placed ${rTrip.student_name} into fallback ${destGrp.mode} ${destGrp.group_id}.`,
          });
        }
      } else {
        unmatchedIds.push(rid);
        actions.push({
          trip_id: rid,
          student_name: rTrip.student_name,
          action: "unmatched",
          from_group_id: oldGroupId,
          to_group_id: null,
          detail: `Could not place ${rTrip.student_name}: ${rTrip.unmatched_reason}`,
        });
      }
    }

    const summary =
      `Driver ${target.student_name} cancelled (${oldGroupId}): ` +
      `${reassignedIds.length}/${displacedIds.length} riders re-matched` +
      (unmatchedIds.length > 0 ? `, ${unmatchedIds.length} unmatched.` : ".");

    return {
      groups: updatedGroups,
      nextGroupNum,
      event: {
        event_id: eventId,
        timestamp,
        cancelled_trip_id: target.id,
        cancelled_student_name: target.student_name,
        cancelled_role: target.role,
        summary,
        actions,
        reassigned_trip_ids: reassignedIds,
        fallback_group_ids: fallbackGroupIds,
        unmatched_trip_ids: unmatchedIds,
      },
    };
  }

  // Rider or cab_pool cancellation: reoptimize & backfill freed seats
  const remainingRiderIds = oldGroup.rider_trip_ids.filter((id) => id !== target.id);
  const remainingRiders = remainingRiderIds.map((id) => tripsById.get(id)!).filter(Boolean);
  const waitingBefore = new Set(
    trips
      .filter((t) => (t.role === "rider" || t.role === "cab_pool") && t.status === "active")
      .map((t) => t.id)
  );

  if (oldGroup.mode === "carpool" && oldGroup.driver_trip_id) {
    const driver = tripsById.get(oldGroup.driver_trip_id)!;
    if (remainingRiders.length === 0) {
      updatedGroups = updatedGroups.filter((g) => g.group_id !== oldGroupId);
      driver.status = "active";
      driver.group_id = null;
    } else {
      const ev = optimizeCarpoolRoute(driver, remainingRiders);
      if (ev) {
        const reopt = buildMatchGroup(oldGroup.group_id, "carpool", driver, remainingRiders, ev);
        updatedGroups = updatedGroups.map((g) => (g.group_id === oldGroupId ? reopt : g));
        actions.push({
          trip_id: driver.id,
          student_name: driver.student_name,
          action: "reoptimized",
          from_group_id: oldGroupId,
          to_group_id: oldGroupId,
          detail: `Re-optimized ${oldGroupId} without ${target.student_name}; driver detour now ${reopt.driver_detour_km.toFixed(1)} km.`,
        });
      }
    }
  } else {
    if (remainingRiders.length >= 2) {
      const res = optimizeCabPoolRoute(remainingRiders);
      if (res) {
        const reopt = buildMatchGroup(
          oldGroup.group_id,
          "cab_pool",
          null,
          remainingRiders,
          res.evaluation
        );
        updatedGroups = updatedGroups.map((g) => (g.group_id === oldGroupId ? reopt : g));
        actions.push({
          trip_id: remainingRiders[0].id,
          student_name: remainingRiders[0].student_name,
          action: "reoptimized",
          from_group_id: oldGroupId,
          to_group_id: oldGroupId,
          detail: `Re-optimized cab pool ${oldGroupId} with ${remainingRiders.length} riders.`,
        });
      }
    } else {
      updatedGroups = updatedGroups.filter((g) => g.group_id !== oldGroupId);
      for (const survivor of remainingRiders) {
        survivor.status = "needs_rebalance";
        survivor.group_id = null;
        survivor.unmatched_reason = null;
      }
    }
  }

  const res = matchTrips(trips, updatedGroups, true, nextGroupNum);
  updatedGroups = res.groups;
  nextGroupNum = res.nextGroupNum;

  for (const tid of waitingBefore) {
    const t = tripsById.get(tid)!;
    if (t.status === "matched" && t.group_id) {
      reassignedIds.push(tid);
      actions.push({
        trip_id: tid,
        student_name: t.student_name,
        action: "moved",
        from_group_id: null,
        to_group_id: t.group_id,
        detail: `Filled freed seat in ${t.group_id} with waiting rider ${t.student_name}.`,
      });
    }
  }

  if (oldGroup.mode === "cab_pool" && remainingRiders.length === 1) {
    const survivor = remainingRiders[0];
    if (survivor.status === "matched" && survivor.group_id) {
      reassignedIds.push(survivor.id);
      actions.push({
        trip_id: survivor.id,
        student_name: survivor.student_name,
        action: "moved",
        from_group_id: oldGroupId,
        to_group_id: survivor.group_id,
        detail: `Re-matched ${survivor.student_name} into ${survivor.group_id}.`,
      });
    } else {
      unmatchedIds.push(survivor.id);
      actions.push({
        trip_id: survivor.id,
        student_name: survivor.student_name,
        action: "unmatched",
        from_group_id: oldGroupId,
        to_group_id: null,
        detail: `${survivor.student_name} could not be re-matched: ${survivor.unmatched_reason}`,
      });
    }
  }

  const summary =
    `Rider ${target.student_name} cancelled (${oldGroupId}); routes re-optimized` +
    (reassignedIds.length > 0
      ? ` and ${reassignedIds.length} waiting rider(s) placed.`
      : ".");

  return {
    groups: updatedGroups,
    nextGroupNum,
    event: {
      event_id: eventId,
      timestamp,
      cancelled_trip_id: target.id,
      cancelled_student_name: target.student_name,
      cancelled_role: target.role,
      summary,
      actions,
      reassigned_trip_ids: reassignedIds,
      fallback_group_ids: fallbackGroupIds,
      unmatched_trip_ids: unmatchedIds,
    },
  };
}
