"""Capacity-, time-window-, and detour-constrained commute matching engine."""

from __future__ import annotations

from app.models import MatchGroup, Trip
from app.routing import (
    RouteEvaluation,
    compute_shared_cost,
    hhmm_to_minutes,
    minutes_to_hhmm,
    optimize_cab_pool_route,
    optimize_carpool_route,
)

DEFAULT_CAB_CAPACITY = 4


def _shared_days(trips: list[Trip]) -> list[str]:
    if not trips:
        return []
    common = set(trips[0].days)
    for t in trips[1:]:
        common &= set(t.days)
    return sorted(common)


def _compute_reliability(trips: list[Trip], evaluation: RouteEvaluation) -> tuple[float, list[str]]:
    """Compute a 0..1 companion reliability score and human-readable match reasons."""
    common_days = _shared_days(trips)
    day_factor = min(1.0, len(common_days) / 3.0) if common_days else 0.35

    detour_ratios = [
        (d.detour_km / d.max_detour_km) if d.max_detour_km > 0 else 0.0
        for d in evaluation.member_detours
    ]
    avg_detour_ratio = sum(detour_ratios) / len(detour_ratios) if detour_ratios else 0.0
    detour_margin = max(0.0, 1.0 - avg_detour_ratio)

    time_tightness = max(0.0, 1.0 - (evaluation.time_shift_mins / 30.0))
    score = round(min(0.99, max(0.45, 0.45 * day_factor + 0.35 * detour_margin + 0.20 * time_tightness)), 2)

    reasons: list[str] = []
    if common_days:
        reasons.append(f"Shared {', '.join(common_days)} schedule")
    if evaluation.driver_detour_km > 0:
        reasons.append(f"+{evaluation.driver_detour_km:.1f} km driver detour")
    else:
        reasons.append("Direct en-route overlap")
    reasons.append(f"Departs {minutes_to_hhmm(evaluation.departure_minutes)}")
    return score, reasons


def build_match_group(
    group_id: str,
    mode: str,
    driver: Trip | None,
    riders: list[Trip],
    evaluation: RouteEvaluation,
) -> MatchGroup:
    """Construct a complete MatchGroup from a validated route evaluation."""
    all_members = ([driver] if driver is not None else []) + riders
    solo_total_km = round(sum(t.solo_distance_km for t in all_members), 2)
    solo_total_cost = round(sum(t.solo_cost for t in all_members), 2)
    shared_route_km = round(evaluation.total_distance_km, 2)
    shared_cost = compute_shared_cost(shared_route_km, mode)

    distance_saved_km = round(solo_total_km - shared_route_km, 2)
    cost_saved = round(max(0.0, solo_total_cost - shared_cost), 2)
    seats_used = sum(r.seats_needed for r in riders)
    seats_capacity = driver.seats_available if driver is not None else DEFAULT_CAB_CAPACITY
    reliability_score, match_reasons = _compute_reliability(all_members, evaluation)

    return MatchGroup(
        group_id=group_id,
        mode=mode,  # type: ignore[arg-type]
        direction=all_members[0].direction,
        driver_trip_id=driver.id if driver is not None else None,
        rider_trip_ids=[r.id for r in riders],
        departure_time=minutes_to_hhmm(evaluation.departure_minutes),
        route_stops=evaluation.route_stops,
        member_detours=evaluation.member_detours,
        seats_used=seats_used,
        seats_capacity=seats_capacity,
        driver_detour_km=evaluation.driver_detour_km,
        solo_total_km=solo_total_km,
        shared_route_km=shared_route_km,
        distance_saved_km=distance_saved_km,
        cost_saved=cost_saved,
        reliability_score=reliability_score,
        match_reasons=match_reasons,
    )


def try_insert_rider(
    rider: Trip,
    group: MatchGroup,
    trips_by_id: dict[str, Trip],
) -> tuple[MatchGroup, float] | None:
    """Try adding a rider to an existing carpool or cab_pool group without breaking limits."""
    if rider.direction != group.direction:
        return None
    if group.seats_used + rider.seats_needed > group.seats_capacity:
        return None

    existing_riders = [trips_by_id[rid] for rid in group.rider_trip_ids]
    candidate_riders = [*existing_riders, rider]

    if group.mode == "carpool" and group.driver_trip_id is not None:
        driver = trips_by_id[group.driver_trip_id]
        ev = optimize_carpool_route(driver, candidate_riders)
        if ev is None:
            return None
        updated = build_match_group(group.group_id, "carpool", driver, candidate_riders, ev)
        if updated.distance_saved_km <= 0:
            return None
        added_km = updated.shared_route_km - group.shared_route_km
        gain = rider.solo_distance_km - added_km
        detour_delta = max(0.0, updated.driver_detour_km - group.driver_detour_km)
        shared_days = len(_shared_days([driver, rider]))
        score = gain - 0.5 * detour_delta - 0.05 * ev.time_shift_mins + 0.5 * shared_days
        return updated, score

    if group.mode == "cab_pool":
        res = optimize_cab_pool_route(candidate_riders)
        if res is None:
            return None
        _, ev = res
        updated = build_match_group(group.group_id, "cab_pool", None, candidate_riders, ev)
        if updated.distance_saved_km <= 0:
            return None
        added_km = updated.shared_route_km - group.shared_route_km
        gain = rider.solo_distance_km - added_km
        shared_days = len(_shared_days(candidate_riders))
        score = gain - 0.05 * ev.time_shift_mins + 0.5 * shared_days
        return updated, score

    return None


def _diagnose_unmatched(trip: Trip, trips: list[Trip], groups: list[MatchGroup]) -> str:
    """Return a concise explanation for why a trip was not placed into a group."""
    same_dir_drivers = [
        t
        for t in trips
        if t.id != trip.id and t.status != "cancelled" and t.direction == trip.direction
    ]
    if trip.role == "driver":
        if not any(t.role in ("rider", "cab_pool") for t in same_dir_drivers):
            return "No active riders traveling in the same direction."
        return "No riders fell within time window and detour limits."

    open_groups = [
        g
        for g in groups
        if g.direction == trip.direction and g.seats_used + trip.seats_needed <= g.seats_capacity
    ]
    if not open_groups and not any(
        t.role == "driver" and t.status == "active" and t.direction == trip.direction
        for t in trips
    ):
        return "No vehicles with spare seats available for this direction."
    if trip.max_detour_km < 0.8:
        return f"Tight max_detour_km ({trip.max_detour_km} km) excluded nearby routes."
    return "No active driver or cab pool matched both time window and detour limits."


def match_trips(
    trips: list[Trip],
    existing_groups: list[MatchGroup] | None = None,
    incremental: bool = False,
    next_group_num: int = 1,
) -> tuple[list[MatchGroup], int]:
    """Group compatible students respecting seat, direction, time-window, and detour limits."""
    trips_by_id = {t.id: t for t in trips}

    if not incremental or existing_groups is None:
        groups: list[MatchGroup] = []
        for t in trips:
            if t.status != "cancelled":
                t.status = "active"
                t.group_id = None
                t.unmatched_reason = None
    else:
        groups = [g.model_copy(deep=True) for g in existing_groups]

    # Candidate riders: prioritize stranded riders needing rebalance first.
    candidate_riders = [
        t
        for t in trips
        if t.role in ("rider", "cab_pool") and t.status in ("active", "needs_rebalance")
    ]
    candidate_riders.sort(
        key=lambda t: (
            0 if t.status == "needs_rebalance" else 1,
            hhmm_to_minutes(t.earliest_departure),
            -t.seats_needed,
        )
    )

    available_drivers = [
        t
        for t in trips
        if t.role == "driver" and t.status in ("active", "needs_rebalance")
    ]
    available_drivers.sort(
        key=lambda t: (-t.seats_available, hhmm_to_minutes(t.earliest_departure))
    )

    # Pass 1: Assign riders to active carpool groups or free drivers.
    for rider in candidate_riders:
        best_choice: tuple[str, int | str, MatchGroup, float] | None = None

        # Option A: insert into an already-formed carpool group.
        for idx, grp in enumerate(groups):
            if grp.mode != "carpool":
                continue
            res = try_insert_rider(rider, grp, trips_by_id)
            if res is not None:
                updated_grp, score = res
                if best_choice is None or score > best_choice[3]:
                    best_choice = ("existing_group", idx, updated_grp, score)

        # Option B: pair with an unmatched driver to start a new carpool group.
        for drv in available_drivers:
            if drv.status != "active" or drv.direction != rider.direction:
                continue
            if rider.seats_needed > drv.seats_available:
                continue
            ev = optimize_carpool_route(drv, [rider])
            if ev is None:
                continue
            temp_id = f"grp-{next_group_num:02d}"
            candidate_grp = build_match_group(temp_id, "carpool", drv, [rider], ev)
            if candidate_grp.distance_saved_km <= 0:
                continue
            shared_days = len(_shared_days([drv, rider]))
            score = (
                candidate_grp.distance_saved_km
                - 0.5 * candidate_grp.driver_detour_km
                - 0.05 * ev.time_shift_mins
                + 0.5 * shared_days
            )
            if best_choice is None or score > best_choice[3]:
                best_choice = ("new_driver", drv.id, candidate_grp, score)

        if best_choice is not None:
            kind, target, formed_grp, _ = best_choice
            if kind == "existing_group":
                groups[int(target)] = formed_grp
            else:
                groups.append(formed_grp)
                next_group_num += 1
                drv_trip = trips_by_id[str(target)]
                drv_trip.status = "matched"
                drv_trip.group_id = formed_grp.group_id
                drv_trip.unmatched_reason = None
            rider.status = "matched"
            rider.group_id = formed_grp.group_id
            rider.unmatched_reason = None

    # Pass 2: Group remaining unmatched riders into shared cab_pool vehicles.
    remaining_riders = [
        t
        for t in candidate_riders
        if t.status in ("active", "needs_rebalance")
    ]
    for rider in remaining_riders:
        if rider.status == "matched":
            continue

        best_cab: tuple[str, int | str, MatchGroup, float] | None = None

        # Option A: join an existing cab_pool with spare seats.
        for idx, grp in enumerate(groups):
            if grp.mode != "cab_pool":
                continue
            res = try_insert_rider(rider, grp, trips_by_id)
            if res is not None:
                updated_grp, score = res
                if best_cab is None or score > best_cab[3]:
                    best_cab = ("existing_cab", idx, updated_grp, score)

        # Option B: pair with another unmatched rider to form a new cab_pool.
        for partner in remaining_riders:
            if partner.id == rider.id or partner.status == "matched":
                continue
            if partner.direction != rider.direction:
                continue
            if rider.seats_needed + partner.seats_needed > DEFAULT_CAB_CAPACITY:
                continue
            res = optimize_cab_pool_route([rider, partner])
            if res is None:
                continue
            _, ev = res
            temp_id = f"grp-{next_group_num:02d}"
            candidate_grp = build_match_group(temp_id, "cab_pool", None, [rider, partner], ev)
            if candidate_grp.distance_saved_km <= 0:
                continue
            shared_days = len(_shared_days([rider, partner]))
            score = candidate_grp.distance_saved_km - 0.05 * ev.time_shift_mins + 0.5 * shared_days
            if best_cab is None or score > best_cab[3]:
                best_cab = ("new_cab", partner.id, candidate_grp, score)

        if best_cab is not None:
            kind, target, formed_grp, _ = best_cab
            if kind == "existing_cab":
                groups[int(target)] = formed_grp
            else:
                groups.append(formed_grp)
                next_group_num += 1
                partner_trip = trips_by_id[str(target)]
                partner_trip.status = "matched"
                partner_trip.group_id = formed_grp.group_id
                partner_trip.unmatched_reason = None
            rider.status = "matched"
            rider.group_id = formed_grp.group_id
            rider.unmatched_reason = None

    # Pass 3: Clean up any unplaced trips and explain why they remained solo.
    for t in trips:
        if t.status in ("active", "needs_rebalance"):
            t.status = "active"
            t.group_id = None
            t.unmatched_reason = _diagnose_unmatched(t, trips, groups)

    return groups, next_group_num
