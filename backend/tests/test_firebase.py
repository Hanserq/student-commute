"""Tests for Firebase Google Sign-In verification and Firestore persistence."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

import app.auth as auth_module
from app.firestore_store import FirestoreStore
from app.main import create_app
from app.store import CommuteStore


class _FakeSnap:
    def __init__(self, doc_id: str, data: dict[str, Any] | None) -> None:
        self.id = doc_id
        self._data = data

    @property
    def exists(self) -> bool:
        return self._data is not None

    def to_dict(self) -> dict[str, Any] | None:
        return dict(self._data) if self._data is not None else None


class _FakeDocRef:
    def __init__(self, col_data: dict[str, dict[str, Any]], doc_id: str) -> None:
        self._col_data = col_data
        self.id = doc_id

    def get(self) -> _FakeSnap:
        return _FakeSnap(self.id, self._col_data.get(self.id))


class _FakeCollection:
    def __init__(self, col_data: dict[str, dict[str, Any]]) -> None:
        self._col_data = col_data

    def document(self, doc_id: str) -> _FakeDocRef:
        return _FakeDocRef(self._col_data, doc_id)

    def stream(self) -> list[_FakeSnap]:
        return [_FakeSnap(k, v) for k, v in self._col_data.items()]


class _FakeBatch:
    def __init__(self) -> None:
        self._ops: list[tuple[str, _FakeDocRef, dict[str, Any] | None]] = []

    def set(self, ref: _FakeDocRef, payload: dict[str, Any]) -> None:
        self._ops.append(("set", ref, dict(payload)))

    def delete(self, ref: _FakeDocRef) -> None:
        self._ops.append(("delete", ref, None))

    def commit(self) -> None:
        for op, ref, payload in self._ops:
            if op == "set" and payload is not None:
                ref._col_data[ref.id] = payload
            elif op == "delete":
                ref._col_data.pop(ref.id, None)


class FakeFirestoreClient:
    """In-process fake Firestore client simulating persistence across cold starts."""

    def __init__(self) -> None:
        self._collections: dict[str, dict[str, dict[str, Any]]] = {}

    def collection(self, name: str) -> _FakeCollection:
        return _FakeCollection(self._collections.setdefault(name, {}))

    def batch(self) -> _FakeBatch:
        return _FakeBatch()


def test_auth_me_requires_valid_google_token(monkeypatch: Any) -> None:
    client = TestClient(create_app(CommuteStore()))

    # Missing or malformed Authorization header -> 401
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Basic abc"}).status_code == 401

    monkeypatch.setattr(auth_module, "get_firebase_app", lambda: object())
    monkeypatch.setattr(
        auth_module.firebase_auth,
        "verify_id_token",
        lambda token, app=None: {
            "uid": "google-uid-123",
            "email": "student@campus.edu",
            "name": "Aarav Student",
            "picture": "https://example.com/pic.png",
            "firebase": {"sign_in_provider": "google.com"},
        },
    )

    resp = client.get("/auth/me", headers={"Authorization": "Bearer valid-id-token"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["uid"] == "google-uid-123"
    assert body["email"] == "student@campus.edu"
    assert body["provider"] == "google.com"


def test_require_auth_enforces_google_signin_on_trip_creation(monkeypatch: Any) -> None:
    monkeypatch.setenv("REQUIRE_AUTH", "true")
    monkeypatch.setattr(auth_module, "get_firebase_app", lambda: object())
    monkeypatch.setattr(
        auth_module.firebase_auth,
        "verify_id_token",
        lambda token, app=None: {
            "uid": "google-uid-999",
            "email": "riya@campus.edu",
            "name": "Riya",
            "firebase": {"sign_in_provider": "google.com"},
        },
    )

    client = TestClient(create_app(CommuteStore()))
    locs = client.get("/locations").json()
    payload = {
        "student_name": "Riya",
        "role": "rider",
        "direction": "to_campus",
        "origin": locs["north_metro"],
        "destination": locs["campus_gate"],
        "earliest_departure": "08:15",
        "latest_departure": "08:35",
        "seats_needed": 1,
        "max_detour_km": 2.5,
    }

    # Unauthenticated write blocked when REQUIRE_AUTH=true
    assert client.post("/trips", json=payload).status_code == 401

    # Authenticated Google Sign-In attaches uid & email to the created Trip
    ok = client.post(
        "/trips",
        json=payload,
        headers={"Authorization": "Bearer mock-token"},
    )
    assert ok.status_code == 201
    trip = ok.json()
    assert trip["user_uid"] == "google-uid-999"
    assert trip["user_email"] == "riya@campus.edu"


def test_firestore_store_persists_across_serverless_cold_starts() -> None:
    fake_db = FakeFirestoreClient()

    # Invocation 1: seed and match
    store1 = FirestoreStore(client=fake_db)
    snap1 = store1.seed_demo(auto_match=True)
    assert len(snap1.trips) == 36
    assert len(snap1.groups) >= 5

    # Invocation 2 (fresh instance simulating Vercel cold start): state reloads cleanly
    store2 = FirestoreStore(client=fake_db)
    snap2 = store2.snapshot()
    assert len(snap2.trips) == 36
    assert len(snap2.groups) == len(snap1.groups)
    assert snap2.savings.distance_saved_km == snap1.savings.distance_saved_km

    # Cancel a driver in invocation 2 and verify invocation 3 sees rebalance log
    drv_id = next(g.driver_trip_id for g in snap2.groups if g.driver_trip_id)
    event, _ = store2.cancel_trip(drv_id)

    store3 = FirestoreStore(client=fake_db)
    snap3 = store3.snapshot()
    assert len(snap3.rebalance_log) == 1
    assert snap3.rebalance_log[0].event_id == event.event_id
