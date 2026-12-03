"""Unit tests for cancellation rebalancing (driver and rider cancellations)."""

import pytest

from app.models import TripCreate
from app.store import CommuteStore
from app.synthetic import CAMPUS_LOCATIONS


def test_driver_cancellation_rebalances_stranded_riders() -> None:
    store = CommuteStore()
    gate = CAMPUS_LOCATIONS["campus_gate"]
    north = CAMPUS_LOCATIONS["north_metro"]
    midtown = CAMPUS_LOCATIONS["midtown_cross"]

    d1 = store.add_trip(
        TripCreate(
            student_name="DriverOne",
            role="driver",
            origin=north,
            destination=gate,
            earliest_departure="08:15",
            latest_departure="08:35",
            seats_available=2,
            max_detour_km=3.0,
        )
    )
    # Backup driver with spare capacity on the same corridor.
    store.add_trip(
        TripCreate(
            student_name="BackupDriver",
            role="driver",
            origin=north,
            destination=gate,
            earliest_departure="08:20",
            latest_departure="08:40",
            seats_available=3,
            max_detour_km=3.0,
        )
    )
    r1 = store.add_trip(
        TripCreate(
            student_name="RiderA",
            role="rider",
            origin=north,
            destination=gate,
            earliest_departure="08:15",
            latest_departure="08:35",
            seats_needed=1,
            max_detour_km=2.5,
        )
    )
    r2 = store.add_trip(
        TripCreate(
            student_name="RiderB",
            role="rider",
            origin=midtown,
            destination=gate,
            earliest_departure="08:25",
            latest_departure="08:55",
            seats_needed=1,
            max_detour_km=2.5,
        )
    )

    snap_before = store.run_match()
    assert len(snap_before.groups) == 1
    active_driver_id = snap_before.groups[0].driver_trip_id
    assert active_driver_id is not None
    assert all(t.status == "matched" for t in snap_before.trips if t.id in (r1.id, r2.id))

    # Cancel the active driver and verify riders are rescued into the backup driver.
    event, snap_after = store.cancel_trip(active_driver_id)
    assert event.cancelled_trip_id == active_driver_id
    assert len(event.reassigned_trip_ids) == 2
    assert event.unmatched_trip_ids == []

    trips_by_id = {t.id: t for t in snap_after.trips}
    assert trips_by_id[active_driver_id].status == "cancelled"
    assert trips_by_id[r1.id].status == "matched"
    assert trips_by_id[r2.id].status == "matched"


def test_driver_cancellation_falls_back_to_cab_pool_when_no_driver_left() -> None:
    store = CommuteStore()
    gate = CAMPUS_LOCATIONS["campus_gate"]
    city = CAMPUS_LOCATIONS["city_center"]

    drv = store.add_trip(
        TripCreate(
            student_name="OnlyDriver",
            role="driver",
            origin=city,
            destination=gate,
            earliest_departure="08:30",
            latest_departure="08:45",
            seats_available=2,
            max_detour_km=2.0,
        )
    )
    r1 = store.add_trip(
        TripCreate(
            student_name="Stranded1",
            role="rider",
            origin=city,
            destination=gate,
            earliest_departure="08:30",
            latest_departure="08:45",
            seats_needed=1,
            max_detour_km=2.0,
        )
    )
    r2 = store.add_trip(
        TripCreate(
            student_name="Stranded2",
            role="rider",
            origin=city,
            destination=gate,
            earliest_departure="08:30",
            latest_departure="08:45",
            seats_needed=1,
            max_detour_km=2.0,
        )
    )

    store.run_match()
    event, snap = store.cancel_trip(drv.id)
    assert len(event.fallback_group_ids) == 1
    assert set(event.reassigned_trip_ids) == {r1.id, r2.id}
    assert len(snap.groups) == 1
    assert snap.groups[0].mode == "cab_pool"


def test_rider_cancellation_frees_seat_for_waiting_rider() -> None:
    store = CommuteStore()
    gate = CAMPUS_LOCATIONS["campus_gate"]
    south = CAMPUS_LOCATIONS["south_hostels"]

    store.add_trip(
        TripCreate(
            student_name="DriverS",
            role="driver",
            origin=south,
            destination=gate,
            earliest_departure="08:30",
            latest_departure="08:45",
            seats_available=1,
            max_detour_km=2.0,
        )
    )
    r1 = store.add_trip(
        TripCreate(
            student_name="FirstRider",
            role="rider",
            origin=south,
            destination=gate,
            earliest_departure="08:30",
            latest_departure="08:45",
            seats_needed=1,
            max_detour_km=2.0,
        )
    )
    r2 = store.add_trip(
        TripCreate(
            student_name="WaitingRider",
            role="rider",
            origin=south,
            destination=gate,
            earliest_departure="08:35",
            latest_departure="08:50",
            seats_needed=1,
            max_detour_km=2.0,
        )
    )

    store.run_match()
    trips_before = {t.id: t for t in store.list_trips()}
    assert trips_before[r1.id].status == "matched"
    assert trips_before[r2.id].status == "active"

    event, snap = store.cancel_trip(r1.id)
    assert r2.id in event.reassigned_trip_ids
    trips_after = {t.id: t for t in snap.trips}
    assert trips_after[r1.id].status == "cancelled"
    assert trips_after[r2.id].status == "matched"


def test_cancel_errors_on_unknown_or_double_cancel() -> None:
    store = CommuteStore()
    with pytest.raises(KeyError):
        store.cancel_trip("trip-999")

    t = store.add_trip(
        TripCreate(
            student_name="Solo",
            role="rider",
            origin=CAMPUS_LOCATIONS["north_metro"],
            destination=CAMPUS_LOCATIONS["campus_gate"],
            earliest_departure="08:00",
            latest_departure="08:20",
            seats_needed=1,
        )
    )
    store.cancel_trip(t.id)
    with pytest.raises(ValueError):
        store.cancel_trip(t.id)
