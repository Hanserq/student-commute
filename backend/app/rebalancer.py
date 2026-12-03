"""Cancellation and automatic rider rebalancing engine."""

from __future__ import annotations

from datetime import datetime, timezone

from app.matcher import build_match_group, match_trips
from app.models import MatchGroup, RebalanceAction, RebalanceEvent, Trip
from app.routing import optimize_cab_pool_route, optimize_carpool_route


def cancel_and_rebalance(
    trip_id: str,
    trips: list[Trip],
    groups: list[MatchGroup],
    next_group_num: int,
    event_num: int,
) -> tuple[list[MatchGroup], RebalanceEvent, int]:
    """Cancel a trip and automatically re-match any affected riders."""
    trips_by_id = {t.id: t for t in trips}
    if trip_id not in trips_by_id:
        raise KeyError(f"Trip '{trip_id}' not found.")

    target = trips_by_id[trip_id]
    if target.status == "cancelled":
        raise ValueError(f"Trip '{trip_id}' is already cancelled.")

    old_group_id = target.group_id
    target.status = "cancelled"
    target.group_id = None
    target.unmatched_reason = None

    actions: list[RebalanceAction] = [
        RebalanceAction(
            trip_id=target.id,
            student_name=target.student_name,
            action="cancelled",
            from_group_id=old_group_id,
            to_group_id=None,
            detail=f"{target.student_name} ({target.role}) cancelled their trip.",
        )
    ]

    reassigned_ids: list[str] = []
    fallback_group_ids: list[str] = []
    unmatched_ids: list[str] = []

    updated_groups = [g.model_copy(deep=True) for g in groups]

    # Case 1: Trip was not in any matched group.
    if old_group_id is None:
        event = RebalanceEvent(
            event_id=f"reb-{event_num:03d}",
            timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            cancelled_trip_id=target.id,
            cancelled_student_name=target.student_name,
            cancelled_role=target.role,
            summary=f"{target.student_name} cancelled an unmatched trip; active groups unchanged.",
            actions=actions,
            reassigned_trip_ids=[],
            fallback_group_ids=[],
            unmatched_trip_ids=[],
        )
        return updated_groups, event, next_group_num

    old_group = next((g for g in updated_groups if g.group_id == old_group_id), None)
    if old_group is None:
        updated_groups, next_group_num = match_trips(
            trips, existing_groups=updated_groups, incremental=True, next_group_num=next_group_num
        )
        event = RebalanceEvent(
            event_id=f"reb-{event_num:03d}",
            timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            cancelled_trip_id=target.id,
            cancelled_student_name=target.student_name,
            cancelled_role=target.role,
            summary=f"{target.student_name} cancelled trip {target.id}.",
            actions=actions,
            reassigned_trip_ids=[],
            fallback_group_ids=[],
            unmatched_trip_ids=[],
        )
        return updated_groups, event, next_group_num

    pre_existing_group_ids = {g.group_id for g in updated_groups if g.group_id != old_group_id}

    # Case 2: A driver cancelled — dissolve the carpool and prioritize stranded riders.
    if target.role == "driver" and old_group.driver_trip_id == target.id:
        displaced_ids = list(old_group.rider_trip_ids)
        updated_groups = [g for g in updated_groups if g.group_id != old_group_id]

        for rid in displaced_ids:
            r_trip = trips_by_id[rid]
            if r_trip.status != "cancelled":
                r_trip.status = "needs_rebalance"
                r_trip.group_id = None
                r_trip.unmatched_reason = None

        updated_groups, next_group_num = match_trips(
            trips,
            existing_groups=updated_groups,
            incremental=True,
            next_group_num=next_group_num,
        )

        new_groups_by_id = {g.group_id: g for g in updated_groups}
        for rid in displaced_ids:
            r_trip = trips_by_id[rid]
            if r_trip.status == "matched" and r_trip.group_id is not None:
                reassigned_ids.append(rid)
                dest_grp = new_groups_by_id[r_trip.group_id]
                if dest_grp.group_id in pre_existing_group_ids:
                    actions.append(
                        RebalanceAction(
                            trip_id=rid,
                            student_name=r_trip.student_name,
                            action="moved",
                            from_group_id=old_group_id,
                            to_group_id=dest_grp.group_id,
                            detail=f"Moved {r_trip.student_name} into existing {dest_grp.mode} {dest_grp.group_id}.",
                        )
                    )
                else:
                    if dest_grp.group_id not in fallback_group_ids:
                        fallback_group_ids.append(dest_grp.group_id)
                    actions.append(
                        RebalanceAction(
                            trip_id=rid,
                            student_name=r_trip.student_name,
                            action="formed_cab_pool",
                            from_group_id=old_group_id,
                            to_group_id=dest_grp.group_id,
                            detail=f"Placed {r_trip.student_name} into fallback {dest_grp.mode} {dest_grp.group_id}.",
                        )
                    )
            else:
                unmatched_ids.append(rid)
                actions.append(
                    RebalanceAction(
                        trip_id=rid,
                        student_name=r_trip.student_name,
                        action="unmatched",
                        from_group_id=old_group_id,
                        to_group_id=None,
                        detail=f"Could not place {r_trip.student_name}: {r_trip.unmatched_reason}",
                    )
                )

        summary = (
            f"Driver {target.student_name} cancelled ({old_group_id}): "
            f"{len(reassigned_ids)}/{len(displaced_ids)} riders re-matched"
            + (f", {len(unmatched_ids)} unmatched." if unmatched_ids else ".")
        )
        event = RebalanceEvent(
            event_id=f"reb-{event_num:03d}",
            timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            cancelled_trip_id=target.id,
            cancelled_student_name=target.student_name,
            cancelled_role=target.role,
            summary=summary,
            actions=actions,
            reassigned_trip_ids=reassigned_ids,
            fallback_group_ids=fallback_group_ids,
            unmatched_trip_ids=unmatched_ids,
        )
        return updated_groups, event, next_group_num

    # Case 3: A rider or cab_pool member cancelled — free seats, reoptimize, and backfill.
    remaining_rider_ids = [rid for rid in old_group.rider_trip_ids if rid != target.id]
    remaining_riders = [trips_by_id[rid] for rid in remaining_rider_ids]
    waiting_before = {
        t.id for t in trips if t.role in ("rider", "cab_pool") and t.status == "active"
    }

    if old_group.mode == "carpool" and old_group.driver_trip_id is not None:
        driver = trips_by_id[old_group.driver_trip_id]
        if not remaining_riders:
            updated_groups = [g for g in updated_groups if g.group_id != old_group_id]
            driver.status = "active"
            driver.group_id = None
        else:
            ev = optimize_carpool_route(driver, remaining_riders)
            if ev is not None:
                reopt = build_match_group(old_group.group_id, "carpool", driver, remaining_riders, ev)
                updated_groups = [
                    reopt if g.group_id == old_group_id else g for g in updated_groups
                ]
                actions.append(
                    RebalanceAction(
                        trip_id=driver.id,
                        student_name=driver.student_name,
                        action="reoptimized",
                        from_group_id=old_group_id,
                        to_group_id=old_group_id,
                        detail=(
                            f"Re-optimized {old_group_id} without {target.student_name}; "
                            f"driver detour now {reopt.driver_detour_km:.1f} km."
                        ),
                    )
                )
    else:
        # Cab-pool cancellation: keep if >= 2 remain, otherwise dissolve & re-match survivor.
        if len(remaining_riders) >= 2:
            res = optimize_cab_pool_route(remaining_riders)
            if res is not None:
                _, ev = res
                reopt = build_match_group(old_group.group_id, "cab_pool", None, remaining_riders, ev)
                updated_groups = [
                    reopt if g.group_id == old_group_id else g for g in updated_groups
                ]
                actions.append(
                    RebalanceAction(
                        trip_id=remaining_riders[0].id,
                        student_name=remaining_riders[0].student_name,
                        action="reoptimized",
                        from_group_id=old_group_id,
                        to_group_id=old_group_id,
                        detail=f"Re-optimized cab pool {old_group_id} with {len(remaining_riders)} riders.",
                    )
                )
        else:
            updated_groups = [g for g in updated_groups if g.group_id != old_group_id]
            for survivor in remaining_riders:
                survivor.status = "needs_rebalance"
                survivor.group_id = None
                survivor.unmatched_reason = None

    # Run incremental matching to fill freed seats or place dissolved cab_pool survivor.
    updated_groups, next_group_num = match_trips(
        trips,
        existing_groups=updated_groups,
        incremental=True,
        next_group_num=next_group_num,
    )

    for tid in waiting_before:
        t = trips_by_id[tid]
        if t.status == "matched" and t.group_id is not None:
            reassigned_ids.append(tid)
            actions.append(
                RebalanceAction(
                    trip_id=tid,
                    student_name=t.student_name,
                    action="moved",
                    from_group_id=None,
                    to_group_id=t.group_id,
                    detail=f"Filled freed seat in {t.group_id} with waiting rider {t.student_name}.",
                )
            )

    if old_group.mode == "cab_pool" and len(remaining_riders) == 1:
        survivor = remaining_riders[0]
        if survivor.status == "matched" and survivor.group_id is not None:
            reassigned_ids.append(survivor.id)
            actions.append(
                RebalanceAction(
                    trip_id=survivor.id,
                    student_name=survivor.student_name,
                    action="moved",
                    from_group_id=old_group_id,
                    to_group_id=survivor.group_id,
                    detail=f"Re-matched {survivor.student_name} into {survivor.group_id}.",
                )
            )
        else:
            unmatched_ids.append(survivor.id)
            actions.append(
                RebalanceAction(
                    trip_id=survivor.id,
                    student_name=survivor.student_name,
                    action="unmatched",
                    from_group_id=old_group_id,
                    to_group_id=None,
                    detail=f"{survivor.student_name} could not be re-matched: {survivor.unmatched_reason}",
                )
            )

    summary = (
        f"Rider {target.student_name} cancelled ({old_group_id}); "
        f"routes re-optimized"
        + (f" and {len(reassigned_ids)} waiting rider(s) placed." if reassigned_ids else ".")
    )
    event = RebalanceEvent(
        event_id=f"reb-{event_num:03d}",
        timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        cancelled_trip_id=target.id,
        cancelled_student_name=target.student_name,
        cancelled_role=target.role,
        summary=summary,
        actions=actions,
        reassigned_trip_ids=reassigned_ids,
        fallback_group_ids=fallback_group_ids,
        unmatched_trip_ids=unmatched_ids,
    )
    return updated_groups, event, next_group_num
