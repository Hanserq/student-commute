import {
  computeSharedCost,
  hhmmToMinutes,
  minutesToHhmm,
  optimizeCabPoolRoute,
  optimizeCarpoolRoute,
  type RouteEvaluation,
} from "./routing.ts";
import type { GroupMode, MatchGroup, Trip } from "./types.ts";

export const DEFAULT_CAB_CAPACITY = 4;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sharedDays(trips: Trip[]): string[] {
  if (trips.length === 0) return [];
  let common = new Set(trips[0].days);
  for (let i = 1; i < trips.length; i++) {
    const nextSet = new Set(trips[i].days);
    common = new Set([...common].filter((d) => nextSet.has(d)));
  }
  return [...common].sort();
}

function computeReliability(
  trips: Trip[],
  evaluation: RouteEvaluation
): { score: number; reasons: string[] } {
  const commonDays = sharedDays(trips);
  const dayFactor = commonDays.length > 0 ? Math.min(1.0, commonDays.length / 3.0) : 0.35;

  const detourRatios = evaluation.member_detours.map((d) =>
    d.max_detour_km > 0 ? d.detour_km / d.max_detour_km : 0.0
  );
  const avgDetourRatio =
    detourRatios.length > 0
      ? detourRatios.reduce((acc, v) => acc + v, 0) / detourRatios.length
      : 0.0;
  const detourMargin = Math.max(0.0, 1.0 - avgDetourRatio);
  const timeTightness = Math.max(0.0, 1.0 - evaluation.time_shift_mins / 30.0);

  const rawScore = 0.45 * dayFactor + 0.35 * detourMargin + 0.2 * timeTightness;
  const score = round2(Math.min(0.99, Math.max(0.45, rawScore)));

  const reasons: string[] = [];
  if (commonDays.length > 0) {
    reasons.push(`Shared ${commonDays.join(", ")} schedule`);
  }
  if (evaluation.driver_detour_km > 0) {
    reasons.push(`+${evaluation.driver_detour_km.toFixed(1)} km driver detour`);
  } else {
    reasons.push("Direct en-route overlap");
  }
  reasons.push(`Departs ${minutesToHhmm(evaluation.departure_minutes)}`);
  return { score, reasons };
}

export function buildMatchGroup(
  groupId: string,
  mode: GroupMode,
  driver: Trip | null,
  riders: Trip[],
  evaluation: RouteEvaluation
): MatchGroup {
  const allMembers = [...(driver ? [driver] : []), ...riders];
  const soloTotalKm = round2(allMembers.reduce((sum, t) => sum + t.solo_distance_km, 0));
  const soloTotalCost = round2(allMembers.reduce((sum, t) => sum + t.solo_cost, 0));
  const sharedRouteKm = round2(evaluation.total_distance_km);
  const sharedCost = computeSharedCost(sharedRouteKm, mode);

  const distanceSavedKm = round2(soloTotalKm - sharedRouteKm);
  const costSaved = round2(Math.max(0.0, soloTotalCost - sharedCost));
  const seatsUsed = riders.reduce((sum, r) => sum + r.seats_needed, 0);
  const seatsCapacity = driver ? driver.seats_available : DEFAULT_CAB_CAPACITY;
  const { score, reasons } = computeReliability(allMembers, evaluation);

  return {
    group_id: groupId,
    mode,
    direction: allMembers[0].direction,
    driver_trip_id: driver ? driver.id : null,
    rider_trip_ids: riders.map((r) => r.id),
    departure_time: minutesToHhmm(evaluation.departure_minutes),
    route_stops: evaluation.route_stops,
    member_detours: evaluation.member_detours,
    seats_used: seatsUsed,
    seats_capacity: seatsCapacity,
    driver_detour_km: evaluation.driver_detour_km,
    solo_total_km: soloTotalKm,
    shared_route_km: sharedRouteKm,
    distance_saved_km: distanceSavedKm,
    cost_saved: costSaved,
    reliability_score: score,
    match_reasons: reasons,
  };
}

export function tryInsertRider(
  rider: Trip,
  group: MatchGroup,
  tripsById: Map<string, Trip>
): { group: MatchGroup; score: number } | null {
  if (rider.direction !== group.direction) return null;
  if (group.seats_used + rider.seats_needed > group.seats_capacity) return null;

  const existingRiders = group.rider_trip_ids.map((id) => tripsById.get(id)!).filter(Boolean);
  const candidateRiders = [...existingRiders, rider];

  if (group.mode === "carpool" && group.driver_trip_id) {
    const driver = tripsById.get(group.driver_trip_id);
    if (!driver) return null;
    const ev = optimizeCarpoolRoute(driver, candidateRiders);
    if (!ev) return null;
    const updated = buildMatchGroup(group.group_id, "carpool", driver, candidateRiders, ev);
    if (updated.distance_saved_km <= 0) return null;
    const addedKm = updated.shared_route_km - group.shared_route_km;
    const gain = rider.solo_distance_km - addedKm;
    const detourDelta = Math.max(0.0, updated.driver_detour_km - group.driver_detour_km);
    const daysCount = sharedDays([driver, rider]).length;
    const score = gain - 0.5 * detourDelta - 0.05 * ev.time_shift_mins + 0.5 * daysCount;
    return { group: updated, score };
  }

  if (group.mode === "cab_pool") {
    const res = optimizeCabPoolRoute(candidateRiders);
    if (!res) return null;
    const updated = buildMatchGroup(
      group.group_id,
      "cab_pool",
      null,
      candidateRiders,
      res.evaluation
    );
    if (updated.distance_saved_km <= 0) return null;
    const addedKm = updated.shared_route_km - group.shared_route_km;
    const gain = rider.solo_distance_km - addedKm;
    const daysCount = sharedDays(candidateRiders).length;
    const score = gain - 0.05 * res.evaluation.time_shift_mins + 0.5 * daysCount;
    return { group: updated, score };
  }

  return null;
}

function diagnoseUnmatched(trip: Trip, trips: Trip[], groups: MatchGroup[]): string {
  const sameDir = trips.filter(
    (t) => t.id !== trip.id && t.status !== "cancelled" && t.direction === trip.direction
  );
  if (trip.role === "driver") {
    if (!sameDir.some((t) => t.role === "rider" || t.role === "cab_pool")) {
      return "No active riders traveling in the same direction.";
    }
    return "No riders fell within time window and detour limits.";
  }

  const hasOpenGroups = groups.some(
    (g) => g.direction === trip.direction && g.seats_used + trip.seats_needed <= g.seats_capacity
  );
  const hasFreeDrivers = trips.some(
    (t) => t.role === "driver" && t.status === "active" && t.direction === trip.direction
  );
  if (!hasOpenGroups && !hasFreeDrivers) {
    return "No vehicles with spare seats available for this direction.";
  }
  if (trip.max_detour_km < 0.8) {
    return `Tight max_detour_km (${trip.max_detour_km} km) excluded nearby routes.`;
  }
  return "No active driver or cab pool matched both time window and detour limits.";
}

export function matchTrips(
  trips: Trip[],
  existingGroups: MatchGroup[] | null = null,
  incremental = false,
  nextGroupNum = 1
): { groups: MatchGroup[]; nextGroupNum: number } {
  const tripsById = new Map<string, Trip>(trips.map((t) => [t.id, t]));

  let groups: MatchGroup[];
  if (!incremental || !existingGroups) {
    groups = [];
    for (const t of trips) {
      if (t.status !== "cancelled") {
        t.status = "active";
        t.group_id = null;
        t.unmatched_reason = null;
      }
    }
  } else {
    groups = structuredClone(existingGroups);
  }

  const candidateRiders = trips
    .filter(
      (t) =>
        (t.role === "rider" || t.role === "cab_pool") &&
        (t.status === "active" || t.status === "needs_rebalance")
    )
    .sort((a, b) => {
      const pA = a.status === "needs_rebalance" ? 0 : 1;
      const pB = b.status === "needs_rebalance" ? 0 : 1;
      if (pA !== pB) return pA - pB;
      const tDiff = hhmmToMinutes(a.earliest_departure) - hhmmToMinutes(b.earliest_departure);
      if (tDiff !== 0) return tDiff;
      return b.seats_needed - a.seats_needed;
    });

  const availableDrivers = trips
    .filter(
      (t) => t.role === "driver" && (t.status === "active" || t.status === "needs_rebalance")
    )
    .sort((a, b) => {
      if (b.seats_available !== a.seats_available) {
        return b.seats_available - a.seats_available;
      }
      return hhmmToMinutes(a.earliest_departure) - hhmmToMinutes(b.earliest_departure);
    });

  // Pass 1: Carpool matching (existing groups or new driver groups)
  for (const rider of candidateRiders) {
    let bestChoice:
      | { kind: "existing_group"; index: number; group: MatchGroup; score: number }
      | { kind: "new_driver"; driverId: string; group: MatchGroup; score: number }
      | null = null;

    for (let idx = 0; idx < groups.length; idx++) {
      const grp = groups[idx];
      if (grp.mode !== "carpool") continue;
      const res = tryInsertRider(rider, grp, tripsById);
      if (res && (!bestChoice || res.score > bestChoice.score)) {
        bestChoice = { kind: "existing_group", index: idx, group: res.group, score: res.score };
      }
    }

    for (const drv of availableDrivers) {
      if (drv.status !== "active" || drv.direction !== rider.direction) continue;
      if (rider.seats_needed > drv.seats_available) continue;
      const ev = optimizeCarpoolRoute(drv, [rider]);
      if (!ev) continue;
      const tempId = `grp-${String(nextGroupNum).padStart(2, "0")}`;
      const candidateGrp = buildMatchGroup(tempId, "carpool", drv, [rider], ev);
      if (candidateGrp.distance_saved_km <= 0) continue;
      const daysCount = sharedDays([drv, rider]).length;
      const score =
        candidateGrp.distance_saved_km -
        0.5 * candidateGrp.driver_detour_km -
        0.05 * ev.time_shift_mins +
        0.5 * daysCount;
      if (!bestChoice || score > bestChoice.score) {
        bestChoice = { kind: "new_driver", driverId: drv.id, group: candidateGrp, score };
      }
    }

    if (bestChoice) {
      if (bestChoice.kind === "existing_group") {
        groups[bestChoice.index] = bestChoice.group;
      } else {
        groups.push(bestChoice.group);
        nextGroupNum += 1;
        const drvTrip = tripsById.get(bestChoice.driverId)!;
        drvTrip.status = "matched";
        drvTrip.group_id = bestChoice.group.group_id;
        drvTrip.unmatched_reason = null;
      }
      rider.status = "matched";
      rider.group_id = bestChoice.group.group_id;
      rider.unmatched_reason = null;
    }
  }

  // Pass 2: Cab-pool clustering for remaining riders
  const remainingRiders = candidateRiders.filter(
    (t) => t.status === "active" || t.status === "needs_rebalance"
  );
  for (const rider of remainingRiders) {
    if (rider.status === "matched") continue;

    let bestCab:
      | { kind: "existing_cab"; index: number; group: MatchGroup; score: number }
      | { kind: "new_cab"; partnerId: string; group: MatchGroup; score: number }
      | null = null;

    for (let idx = 0; idx < groups.length; idx++) {
      const grp = groups[idx];
      if (grp.mode !== "cab_pool") continue;
      const res = tryInsertRider(rider, grp, tripsById);
      if (res && (!bestCab || res.score > bestCab.score)) {
        bestCab = { kind: "existing_cab", index: idx, group: res.group, score: res.score };
      }
    }

    for (const partner of remainingRiders) {
      if (partner.id === rider.id || partner.status === "matched") continue;
      if (partner.direction !== rider.direction) continue;
      if (rider.seats_needed + partner.seats_needed > DEFAULT_CAB_CAPACITY) continue;
      const res = optimizeCabPoolRoute([rider, partner]);
      if (!res) continue;
      const tempId = `grp-${String(nextGroupNum).padStart(2, "0")}`;
      const candidateGrp = buildMatchGroup(
        tempId,
        "cab_pool",
        null,
        [rider, partner],
        res.evaluation
      );
      if (candidateGrp.distance_saved_km <= 0) continue;
      const daysCount = sharedDays([rider, partner]).length;
      const score =
        candidateGrp.distance_saved_km -
        0.05 * res.evaluation.time_shift_mins +
        0.5 * daysCount;
      if (!bestCab || score > bestCab.score) {
        bestCab = { kind: "new_cab", partnerId: partner.id, group: candidateGrp, score };
      }
    }

    if (bestCab) {
      if (bestCab.kind === "existing_cab") {
        groups[bestCab.index] = bestCab.group;
      } else {
        groups.push(bestCab.group);
        nextGroupNum += 1;
        const partnerTrip = tripsById.get(bestCab.partnerId)!;
        partnerTrip.status = "matched";
        partnerTrip.group_id = bestCab.group.group_id;
        partnerTrip.unmatched_reason = null;
      }
      rider.status = "matched";
      rider.group_id = bestCab.group.group_id;
      rider.unmatched_reason = null;
    }
  }

  // Pass 3: Annotate remaining unmatched trips
  for (const t of trips) {
    if (t.status === "active" || t.status === "needs_rebalance") {
      t.status = "active";
      t.group_id = null;
      t.unmatched_reason = diagnoseUnmatched(t, trips, groups);
    }
  }

  return { groups, nextGroupNum };
}
