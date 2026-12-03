"""End-to-end API tests covering all 5 Student Commute Matcher challenges."""

from fastapi.testclient import TestClient

from app.main import create_app


def test_end_to_end_commute_matcher_flow() -> None:
    client = TestClient(create_app())

    assert client.get("/health").status_code == 200
    locs_resp = client.get("/locations")
    assert locs_resp.status_code == 200
    locs = locs_resp.json()
    assert "campus_gate" in locs

    # Challenge 5: Seed synthetic 36-student dataset and match.
    seed_resp = client.post("/demo/seed?auto_match=true")
    assert seed_resp.status_code == 200
    snap = seed_resp.json()
    assert len(snap["trips"]) == 36
    assert snap["savings"]["vehicles_after"] < snap["savings"]["vehicles_before"]
    assert snap["savings"]["distance_saved_km"] > 0
    assert snap["savings"]["cost_saved"] > 0

    # Challenge 1: Register a live student trip and auto-match.
    new_trip_payload = {
        "student_name": "LiveStudent",
        "role": "rider",
        "direction": "to_campus",
        "origin": locs["midtown_cross"],
        "destination": locs["campus_gate"],
        "earliest_departure": "08:20",
        "latest_departure": "08:50",
        "seats_needed": 1,
        "max_detour_km": 2.5,
        "days": ["Mon", "Wed", "Fri"],
    }
    reg_resp = client.post("/trips?auto_match=true", json=new_trip_payload)
    assert reg_resp.status_code == 201
    created = reg_resp.json()
    assert created["student_name"] == "LiveStudent"

    # Reject invalid payload (earliest > latest).
    bad_payload = {**new_trip_payload, "earliest_departure": "09:30", "latest_departure": "08:00"}
    assert client.post("/trips", json=bad_payload).status_code == 422

    # Challenges 2 & 3: Inspect matched groups and verify constraints.
    groups_resp = client.get("/groups")
    assert groups_resp.status_code == 200
    groups = groups_resp.json()
    carpools = [g for g in groups if g["mode"] == "carpool" and g["driver_trip_id"]]
    assert len(carpools) >= 1
    for grp in groups:
        assert grp["seats_used"] <= grp["seats_capacity"]

    # Challenge 4: Cancel a matched driver and verify rebalance event & updated savings.
    driver_to_cancel = carpools[0]["driver_trip_id"]
    cancel_resp = client.post(f"/trips/{driver_to_cancel}/cancel")
    assert cancel_resp.status_code == 200
    cancel_data = cancel_resp.json()
    assert cancel_data["event"]["cancelled_trip_id"] == driver_to_cancel
    assert len(cancel_data["snapshot"]["rebalance_log"]) == 1

    # Verify 404 / 400 error handling on cancel.
    assert client.post("/trips/nonexistent/cancel").status_code == 404
    assert client.post(f"/trips/{driver_to_cancel}/cancel").status_code == 400

    savings_resp = client.get("/savings")
    assert savings_resp.status_code == 200
    savings = savings_resp.json()
    assert savings["cancelled_students"] == 1
    assert savings["co2_saved_kg"] > 0
