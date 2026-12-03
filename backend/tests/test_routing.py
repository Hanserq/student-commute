"""Unit tests for offline geographic routing, time windows, and detour optimization."""

from app.models import Location, Trip
from app.routing import (
    compute_solo_cost,
    haversine_km,
    hhmm_to_minutes,
    minutes_to_hhmm,
    optimize_carpool_route,
    road_distance_km,
)
from app.synthetic import CAMPUS_LOCATIONS


def _make_trip(
    trip_id: str,
    name: str,
    role: str,
    origin: Location,
    dest: Location,
    earliest: str,
    latest: str,
    seats_avail: int = 0,
    seats_need: int = 1,
    max_detour: float = 2.5,
) -> Trip:
    solo_km = road_distance_km(origin, dest)
    return Trip(
        id=trip_id,
        student_name=name,
        role=role,  # type: ignore[arg-type]
        direction="to_campus",
        origin=origin,
        destination=dest,
        earliest_departure=earliest,
        latest_departure=latest,
        seats_available=seats_avail,
        seats_needed=seats_need,
        max_detour_km=max_detour,
        days=["Mon", "Wed", "Fri"],
        status="active",
        group_id=None,
        solo_distance_km=solo_km,
        solo_cost=compute_solo_cost(solo_km, role),  # type: ignore[arg-type]
        unmatched_reason=None,
    )


def test_distance_and_time_helpers() -> None:
    gate = CAMPUS_LOCATIONS["campus_gate"]
    north = CAMPUS_LOCATIONS["north_metro"]
    assert haversine_km(gate, gate) == 0.0
    assert road_distance_km(gate, gate) == 0.0
    dist = road_distance_km(north, gate)
    assert 10.0 < dist < 20.0
    assert hhmm_to_minutes("08:30") == 510
    assert minutes_to_hhmm(510) == "08:30"


def test_en_route_pickup_is_valid_with_minimal_detour() -> None:
    gate = CAMPUS_LOCATIONS["campus_gate"]
    driver = _make_trip(
        "t1", "Driver", "driver", CAMPUS_LOCATIONS["civil_lines"], gate, "08:00", "08:20", seats_avail=3, max_detour=3.0
    )
    en_route_rider = _make_trip(
        "t2", "Rider", "rider", CAMPUS_LOCATIONS["midtown_cross"], gate, "08:15", "08:50", seats_need=1, max_detour=2.0
    )
    ev = optimize_carpool_route(driver, [en_route_rider])
    assert ev is not None
    assert ev.valid
    assert ev.driver_detour_km <= 3.0
    assert len(ev.route_stops) == 3
    assert ev.route_stops[0].type == "origin"
    assert ev.route_stops[1].type == "pickup"
    assert ev.route_stops[2].type == "dropoff"


def test_rejects_excessive_detour_or_non_overlapping_window() -> None:
    gate = CAMPUS_LOCATIONS["campus_gate"]
    driver = _make_trip(
        "t1", "Driver", "driver", CAMPUS_LOCATIONS["south_hostels"], gate, "08:00", "08:15", seats_avail=2, max_detour=1.0
    )
    # Far opposite side of campus — detour far exceeds 1.0 km.
    far_rider = _make_trip(
        "t2", "Far", "rider", CAMPUS_LOCATIONS["civil_lines"], gate, "08:00", "08:30", seats_need=1, max_detour=2.0
    )
    assert optimize_carpool_route(driver, [far_rider]) is None

    # Same corridor, but non-overlapping late time window.
    late_rider = _make_trip(
        "t3", "Late", "rider", CAMPUS_LOCATIONS["saket_metro"], gate, "10:00", "10:20", seats_need=1, max_detour=2.0
    )
    assert optimize_carpool_route(driver, [late_rider]) is None
