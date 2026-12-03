"""Offline geographic distance, time-window, cost, and route optimization helpers."""

from __future__ import annotations

from dataclasses import dataclass
from itertools import permutations
import math

from app.models import (
    Location,
    MemberDetour,
    RouteStop,
    StopType,
    Trip,
    TripRole,
)

EARTH_RADIUS_KM = 6371.0
URBAN_ROAD_FACTOR = 1.3
AVG_CITY_SPEED_KMH = 25.0
SAME_POINT_THRESHOLD_KM = 0.05


@dataclass(frozen=True)
class RouteEvaluation:
    """Result of evaluating a candidate pickup/dropoff route order."""

    departure_minutes: int
    total_distance_km: float
    route_stops: list[RouteStop]
    member_detours: list[MemberDetour]
    driver_detour_km: float
    time_shift_mins: int
    valid: bool


def haversine_km(a: Location, b: Location) -> float:
    """Compute great-circle distance between two coordinates in kilometers."""
    lat1, lon1 = math.radians(a.lat), math.radians(a.lng)
    lat2, lon2 = math.radians(b.lat), math.radians(b.lng)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    sin_dlat = math.sin(dlat / 2.0)
    sin_dlon = math.sin(dlon / 2.0)
    h = sin_dlat * sin_dlat + math.cos(lat1) * math.cos(lat2) * sin_dlon * sin_dlon
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(h)))


def road_distance_km(a: Location, b: Location, road_factor: float = URBAN_ROAD_FACTOR) -> float:
    """Estimate urban driving distance from Haversine distance."""
    raw = haversine_km(a, b)
    if raw < 1e-6:
        return 0.0
    return round(raw * road_factor, 2)


def estimate_minutes(distance_km: float, speed_kmh: float = AVG_CITY_SPEED_KMH) -> int:
    """Convert route distance to travel minutes at average urban speed."""
    if distance_km <= 0.0:
        return 0
    return int(round((distance_km / speed_kmh) * 60.0))


def hhmm_to_minutes(hhmm: str) -> int:
    """Convert 24-hour 'HH:MM' string into minutes since midnight."""
    hours, mins = map(int, hhmm.split(":"))
    return hours * 60 + mins


def minutes_to_hhmm(minutes: int) -> str:
    """Convert minutes since midnight into 'HH:MM' string."""
    minutes = minutes % (24 * 60)
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def compute_solo_cost(distance_km: float, role: TripRole) -> float:
    """Estimate solo trip cost in INR."""
    if role == "driver":
        return round(max(25.0, distance_km * 8.0), 2)
    return round(30.0 + distance_km * 14.0, 2)


def compute_shared_cost(shared_distance_km: float, mode: str) -> float:
    """Estimate single shared vehicle trip cost in INR."""
    if mode == "carpool":
        return round(max(25.0, shared_distance_km * 8.0), 2)
    return round(30.0 + shared_distance_km * 14.0, 2)


def _same_place(a: Location, b: Location) -> bool:
    return haversine_km(a, b) <= SAME_POINT_THRESHOLD_KM


@dataclass(frozen=True)
class _WayPoint:
    trip: Trip
    stop_type: StopType
    location: Location


def _evaluate_stop_sequence(
    anchor_trip: Trip,
    passengers: list[Trip],
    sequence: list[_WayPoint],
    is_driver_anchor: bool,
) -> RouteEvaluation | None:
    """Evaluate distance, per-member detours, and feasible departure window for a stop order."""
    cum_km: list[float] = [0.0]
    for idx in range(1, len(sequence)):
        leg_km = road_distance_km(sequence[idx - 1].location, sequence[idx].location)
        cum_km.append(round(cum_km[-1] + leg_km, 2))

    total_km = cum_km[-1]

    # Map pickup/dropoff indices for every passenger.
    pickup_idx: dict[str, int] = {}
    dropoff_idx: dict[str, int] = {}
    for idx, wp in enumerate(sequence):
        if wp.stop_type == "origin" and wp.trip.id == anchor_trip.id and not is_driver_anchor:
            pickup_idx[wp.trip.id] = idx
        elif wp.stop_type == "pickup":
            pickup_idx[wp.trip.id] = idx
        elif wp.stop_type == "dropoff":
            dropoff_idx[wp.trip.id] = idx

    # Any passenger sharing the anchor's origin/destination rides along those anchor endpoints.
    for p in passengers:
        if p.id not in pickup_idx and _same_place(p.origin, sequence[0].location):
            pickup_idx[p.id] = 0
        if p.id not in dropoff_idx and _same_place(p.destination, sequence[-1].location):
            dropoff_idx[p.id] = len(sequence) - 1
        if p.id not in pickup_idx or p.id not in dropoff_idx:
            return None
        if pickup_idx[p.id] >= dropoff_idx[p.id]:
            return None

    # Compute feasible vehicle departure window [t_min, t_max] at sequence[0].
    t_min = hhmm_to_minutes(anchor_trip.earliest_departure)
    t_max = hhmm_to_minutes(anchor_trip.latest_departure)

    for p in passengers:
        offset_mins = estimate_minutes(cum_km[pickup_idx[p.id]])
        p_min = hhmm_to_minutes(p.earliest_departure) - offset_mins
        p_max = hhmm_to_minutes(p.latest_departure) - offset_mins
        t_min = max(t_min, p_min)
        t_max = min(t_max, p_max)
        if t_min > t_max:
            return None

    anchor_mid = (
        hhmm_to_minutes(anchor_trip.earliest_departure)
        + hhmm_to_minutes(anchor_trip.latest_departure)
    ) // 2
    departure_minutes = min(max(anchor_mid, t_min), t_max)
    time_shift_mins = abs(departure_minutes - anchor_mid)

    # Check per-person detour limits.
    member_detours: list[MemberDetour] = []
    driver_detour_km = 0.0
    if is_driver_anchor:
        driver_detour_km = round(max(0.0, total_km - anchor_trip.solo_distance_km), 2)
        if driver_detour_km > anchor_trip.max_detour_km + 1e-6:
            return None
        member_detours.append(
            MemberDetour(
                trip_id=anchor_trip.id,
                student_name=anchor_trip.student_name,
                role=anchor_trip.role,
                solo_km=anchor_trip.solo_distance_km,
                shared_km=total_km,
                detour_km=driver_detour_km,
                max_detour_km=anchor_trip.max_detour_km,
            )
        )

    for p in passengers:
        p_shared_km = round(cum_km[dropoff_idx[p.id]] - cum_km[pickup_idx[p.id]], 2)
        p_detour_km = round(max(0.0, p_shared_km - p.solo_distance_km), 2)
        if p_detour_km > p.max_detour_km + 1e-6:
            return None
        member_detours.append(
            MemberDetour(
                trip_id=p.id,
                student_name=p.student_name,
                role=p.role,
                solo_km=p.solo_distance_km,
                shared_km=p_shared_km,
                detour_km=p_detour_km,
                max_detour_km=p.max_detour_km,
            )
        )

    stops = [
        RouteStop(
            trip_id=wp.trip.id,
            student_name=wp.trip.student_name,
            type=wp.stop_type,
            label=wp.location.name,
            lat=wp.location.lat,
            lng=wp.location.lng,
            eta=minutes_to_hhmm(departure_minutes + estimate_minutes(cum_km[idx])),
        )
        for idx, wp in enumerate(sequence)
    ]

    return RouteEvaluation(
        departure_minutes=departure_minutes,
        total_distance_km=round(total_km, 2),
        route_stops=stops,
        member_detours=member_detours,
        driver_detour_km=driver_detour_km,
        time_shift_mins=time_shift_mins,
        valid=True,
    )


def _generate_intermediate_sequences(
    anchor_trip: Trip,
    passengers: list[Trip],
    is_driver_anchor: bool,
) -> list[list[_WayPoint]]:
    """Build valid intermediate stop permutations keeping pickup before dropoff."""
    start_wp = _WayPoint(anchor_trip, "origin", anchor_trip.origin)
    end_wp = _WayPoint(anchor_trip, "dropoff", anchor_trip.destination)

    intermediate: list[_WayPoint] = []
    for p in passengers:
        if not _same_place(p.origin, anchor_trip.origin):
            intermediate.append(_WayPoint(p, "pickup", p.origin))
        if not _same_place(p.destination, anchor_trip.destination):
            intermediate.append(_WayPoint(p, "dropoff", p.destination))

    # For small groups (<= 4 riders), intermediate stops are typically <= 4 (at most 24 orders).
    # If both pickup & dropoff differ for 4 riders (8 stops), use a nearest-next heuristic fallback.
    if len(intermediate) <= 5:
        sequences: list[list[_WayPoint]] = []
        for perm in permutations(intermediate):
            picked: set[str] = {
                p.id for p in passengers if _same_place(p.origin, anchor_trip.origin)
            }
            valid_order = True
            for wp in perm:
                if wp.stop_type == "pickup":
                    picked.add(wp.trip.id)
                elif wp.stop_type == "dropoff" and wp.trip.id not in picked:
                    valid_order = False
                    break
            if valid_order:
                sequences.append([start_wp, *perm, end_wp])
        return sequences

    # Greedy nearest-feasible order when intermediate stop count > 5.
    remaining = list(intermediate)
    picked = {p.id for p in passengers if _same_place(p.origin, anchor_trip.origin)}
    ordered = [start_wp]
    while remaining:
        candidates = [
            wp
            for wp in remaining
            if wp.stop_type == "pickup" or wp.trip.id in picked
        ]
        next_wp = min(
            candidates,
            key=lambda wp: road_distance_km(ordered[-1].location, wp.location),
        )
        ordered.append(next_wp)
        if next_wp.stop_type == "pickup":
            picked.add(next_wp.trip.id)
        remaining.remove(next_wp)
    ordered.append(end_wp)
    return [ordered]


def optimize_carpool_route(driver: Trip, riders: list[Trip]) -> RouteEvaluation | None:
    """Find the shortest valid stop ordering for a driver and list of riders."""
    best: RouteEvaluation | None = None
    for seq in _generate_intermediate_sequences(driver, riders, is_driver_anchor=True):
        ev = _evaluate_stop_sequence(driver, riders, seq, is_driver_anchor=True)
        if ev is not None and (best is None or ev.total_distance_km < best.total_distance_km):
            best = ev
    return best


def optimize_cab_pool_route(riders: list[Trip]) -> tuple[Trip, RouteEvaluation] | None:
    """Find the best anchor rider and stop order for a driverless shared cab pool."""
    if len(riders) < 2:
        return None
    best_pair: tuple[Trip, RouteEvaluation] | None = None
    for anchor in riders:
        others = [r for r in riders if r.id != anchor.id]
        for seq in _generate_intermediate_sequences(anchor, others, is_driver_anchor=False):
            ev = _evaluate_stop_sequence(anchor, riders, seq, is_driver_anchor=False)
            if ev is not None and (
                best_pair is None or ev.total_distance_km < best_pair[1].total_distance_km
            ):
                best_pair = (anchor, ev)
    return best_pair
