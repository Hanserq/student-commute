import assert from "node:assert/strict";
import test from "node:test";
import { matchTrips } from "../src/lib/matcher.ts";
import { ConflictError, NotFoundError } from "../src/lib/rebalancer.ts";
import { CommuteService } from "../src/lib/store.ts";
import { CAMPUS_LOCATIONS } from "../src/lib/synthetic.ts";

test("synthetic dataset enforces seat limits, detour limits, and proves savings", async () => {
  const svc = new CommuteService(null);
  const snap = await svc.seedDemo(true, 42);

  assert.equal(snap.storage, "memory");
  assert.equal(snap.trips.length, 36);
  assert.ok(snap.groups.length >= 5);
  assert.ok(snap.savings.matched_students >= 25);
  assert.ok(snap.savings.gate_congestion_reduction_pct > 50);
  assert.ok(snap.savings.distance_saved_km > 100);
  assert.ok(snap.savings.cost_saved > 1000);

  for (const grp of snap.groups) {
    assert.ok(grp.seats_used <= grp.seats_capacity);
    assert.ok(grp.distance_saved_km > 0);
    for (const md of grp.member_detours) {
      assert.ok(md.detour_km <= md.max_detour_km + 1e-6);
    }
  }

  const farah = snap.trips.find((t) => t.student_name === "Farah");
  assert.ok(farah);
  assert.equal(farah.status, "active");
  assert.ok(farah.unmatched_reason);
});

test("direction isolation and seat capacity constraints hold", async () => {
  const svc = new CommuteService(null);
  await svc.reset();

  await svc.addTrip({
    student_name: "DriverTo",
    role: "driver",
    direction: "to_campus",
    origin: CAMPUS_LOCATIONS.north_metro,
    destination: CAMPUS_LOCATIONS.campus_gate,
    earliest_departure: "08:15",
    latest_departure: "08:30",
    seats_available: 1,
    max_detour_km: 2.5,
  });

  await svc.addTrip({
    student_name: "ReverseRider",
    role: "rider",
    direction: "from_campus",
    origin: CAMPUS_LOCATIONS.campus_gate,
    destination: CAMPUS_LOCATIONS.north_metro,
    earliest_departure: "08:15",
    latest_departure: "08:30",
    seats_needed: 1,
    max_detour_km: 2.5,
  });

  const snap = await svc.runMatch();
  assert.equal(snap.groups.length, 0);

  const { trip: r1 } = await svc.addTrip({
    student_name: "SameDir1",
    role: "rider",
    direction: "to_campus",
    origin: CAMPUS_LOCATIONS.north_metro,
    destination: CAMPUS_LOCATIONS.campus_gate,
    earliest_departure: "08:15",
    latest_departure: "08:30",
    seats_needed: 1,
  });
  const { trip: r2 } = await svc.addTrip({
    student_name: "SameDir2",
    role: "rider",
    direction: "to_campus",
    origin: CAMPUS_LOCATIONS.north_metro,
    destination: CAMPUS_LOCATIONS.campus_gate,
    earliest_departure: "08:15",
    latest_departure: "08:30",
    seats_needed: 1,
  });

  const snap2 = await svc.runMatch();
  assert.equal(snap2.groups.length, 1);
  assert.equal(snap2.groups[0].seats_used, 1);
  const matchedIds = new Set(snap2.groups[0].rider_trip_ids);
  assert.equal(matchedIds.has(r1.id) !== matchedIds.has(r2.id), true);
});

test("driver cancellation rebalances riders and rider cancellation backfills", async () => {
  const svc = new CommuteService(null);
  const snap = await svc.seedDemo(true, 42);
  const carpool = snap.groups.find((g) => g.mode === "carpool" && g.driver_trip_id);
  assert.ok(carpool && carpool.driver_trip_id);

  const expectedDisplaced = carpool.rider_trip_ids.length;
  const { event, snapshot: afterDriverCancel } = await svc.cancelTrip(carpool.driver_trip_id);
  assert.equal(event.cancelled_trip_id, carpool.driver_trip_id);
  assert.equal(event.reassigned_trip_ids.length, expectedDisplaced);
  assert.equal(afterDriverCancel.rebalance_log.length, 1);

  await assert.rejects(() => svc.cancelTrip("trip-999"), NotFoundError);
  await assert.rejects(() => svc.cancelTrip(carpool.driver_trip_id!), ConflictError);

  // Verify cab-pool fallback when only 1 driver exists and cancels
  await svc.reset();
  const { trip: drv } = await svc.addTrip({
    student_name: "OnlyDriver",
    role: "driver",
    origin: CAMPUS_LOCATIONS.city_center,
    destination: CAMPUS_LOCATIONS.campus_gate,
    earliest_departure: "08:30",
    latest_departure: "08:45",
    seats_available: 2,
    max_detour_km: 2.0,
  });
  await svc.addTrip({
    student_name: "Stranded1",
    role: "rider",
    origin: CAMPUS_LOCATIONS.city_center,
    destination: CAMPUS_LOCATIONS.campus_gate,
    earliest_departure: "08:30",
    latest_departure: "08:45",
    seats_needed: 1,
  });
  await svc.addTrip({
    student_name: "Stranded2",
    role: "rider",
    origin: CAMPUS_LOCATIONS.city_center,
    destination: CAMPUS_LOCATIONS.campus_gate,
    earliest_departure: "08:30",
    latest_departure: "08:45",
    seats_needed: 1,
  });

  await svc.runMatch();
  const { event: fbEvent, snapshot: fbSnap } = await svc.cancelTrip(drv.id);
  assert.equal(fbEvent.fallback_group_ids.length, 1);
  assert.equal(fbSnap.groups.length, 1);
  assert.equal(fbSnap.groups[0].mode, "cab_pool");
});

test("matchTrips returns clean empty array when no trips exist", () => {
  const res = matchTrips([]);
  assert.deepEqual(res.groups, []);
});
