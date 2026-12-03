"""Unit tests for route matching, seat limits, and detour invariants."""

from app.matcher import match_trips
from app.models import Location, Trip
from app.routing import compute_solo_cost, road_distance_km
from app.store import CommuteStore
from app.synthetic import CAMPUS_LOCATIONS


def _trip(
    tid: str,
    name: str,
    role: str,
    origin: Location,
    dest: Location,
    earliest: str,
    latest: str,
    direction: str = "to_campus",
    seats_avail: int = 0,
    seats_need: int = 1,
    max_detour: float = 2.5,
) -> Trip:
    solo_km = road_distance_km(origin, dest)
    return Trip(
        id=tid,
        student_name=name,
        role=role,  # type: ignore[arg-type]
        direction=direction,  # type: ignore[arg-type]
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


def test_direction_isolation() -> None:
    gate = CAMPUS_LOCATIONS["campus_gate"]
    north = CAMPUS_LOCATIONS["north_metro"]
    driver = _trip("t1", "D", "driver", north, gate, "08:15", "08:30", direction="to_campus", seats_avail=3)
    reverse_rider = _trip("t2", "R", "rider", gate, north, "08:15", "08:30", direction="from_campus", seats_need=1)
    groups, _ = match_trips([driver, reverse_rider])
    assert groups == []
    assert driver.status == "active"
    assert reverse_rider.status == "active"


def test_respects_seat_capacity() -> None:
    gate = CAMPUS_LOCATIONS["campus_gate"]
    north = CAMPUS_LOCATIONS["north_metro"]
    driver = _trip("t1", "D", "driver", north, gate, "08:15", "08:30", seats_avail=2)
    r1 = _trip("t2", "R1", "rider", north, gate, "08:15", "08:30", seats_need=1)
    r2 = _trip("t3", "R2", "rider", north, gate, "08:15", "08:30", seats_need=2)
    groups, _ = match_trips([driver, r1, r2])
    assert len(groups) == 1
    assert groups[0].seats_used <= groups[0].seats_capacity
    # Driver had 2 seats: either R2 (2 seats) fits alone, or R1 (1 seat) fits alone; never 3!
    assert sum(1 for r in (r1, r2) if r.status == "matched") == 1


def test_cab_pool_clusters_nearby_riders_without_driver() -> None:
    gate = CAMPUS_LOCATIONS["campus_gate"]
    city = CAMPUS_LOCATIONS["city_center"]
    r1 = _trip("t1", "R1", "cab_pool", city, gate, "08:20", "08:40")
    r2 = _trip("t2", "R2", "cab_pool", city, gate, "08:25", "08:45")
    groups, _ = match_trips([r1, r2])
    assert len(groups) == 1
    assert groups[0].mode == "cab_pool"
    assert groups[0].distance_saved_km > 0
    assert r1.status == "matched"
    assert r2.status == "matched"


def test_synthetic_dataset_enforces_all_seat_and_detour_limits() -> None:
    store = CommuteStore()
    snap = store.seed_demo(auto_match=True)

    assert len(snap.trips) == 36
    assert len(snap.groups) >= 5
    assert snap.savings.matched_students >= 25
    assert snap.savings.gate_congestion_reduction_pct > 50.0
    assert snap.savings.distance_saved_km > 100.0
    assert snap.savings.cost_saved > 1000.0

    for grp in snap.groups:
        assert grp.seats_used <= grp.seats_capacity
        assert grp.distance_saved_km > 0
        for md in grp.member_detours:
            assert md.detour_km <= md.max_detour_km + 1e-6

    # Late-window outlier (Farah at 10:15) should remain unmatched with explanation.
    farah = next(t for t in snap.trips if t.student_name == "Farah")
    assert farah.status == "active"
    assert farah.unmatched_reason is not None
