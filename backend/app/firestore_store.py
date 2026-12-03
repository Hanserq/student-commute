"""Cloud Firestore persistence backend implementing CommuteStore hooks."""

from __future__ import annotations

from typing import Any

from firebase_admin import firestore

from app.firebase_client import get_firebase_app
from app.models import MatchGroup, RebalanceEvent, Trip
from app.store import CommuteStore


class FirestoreStore(CommuteStore):
    """Firestore-backed store so state persists across Vercel serverless invocations."""

    TRIPS_COL = "commute_trips"
    GROUPS_COL = "commute_groups"
    EVENTS_COL = "commute_rebalance_log"
    META_COL = "commute_meta"
    META_DOC = "state"

    def __init__(self, client: Any | None = None) -> None:
        super().__init__()
        if client is not None:
            self._db = client
        else:
            app = get_firebase_app()
            if app is None:
                raise RuntimeError(
                    "FirestoreStore requires Firebase credentials in environment."
                )
            self._db = firestore.client(app=app)

    def _load_state(self) -> None:
        meta_snap = self._db.collection(self.META_COL).document(self.META_DOC).get()
        if meta_snap.exists:
            meta = meta_snap.to_dict() or {}
            self._next_trip_num = int(meta.get("next_trip_num", 1))
            self._next_group_num = int(meta.get("next_group_num", 1))
            self._next_event_num = int(meta.get("next_event_num", 1))
        else:
            self._next_trip_num = 1
            self._next_group_num = 1
            self._next_event_num = 1

        trips = [
            Trip.model_validate(doc.to_dict())
            for doc in self._db.collection(self.TRIPS_COL).stream()
        ]
        trips.sort(key=lambda t: t.id)
        self._trips = trips

        groups = [
            MatchGroup.model_validate(doc.to_dict())
            for doc in self._db.collection(self.GROUPS_COL).stream()
        ]
        groups.sort(key=lambda g: g.group_id)
        self._groups = groups

        events = [
            RebalanceEvent.model_validate(doc.to_dict())
            for doc in self._db.collection(self.EVENTS_COL).stream()
        ]
        events.sort(key=lambda e: e.event_id, reverse=True)
        self._rebalance_log = events

    def _sync_collection(self, batch: Any, col_name: str, desired: dict[str, dict[str, Any]]) -> None:
        col_ref = self._db.collection(col_name)
        existing_ids = {doc.id for doc in col_ref.stream()}
        for stale_id in existing_ids - set(desired.keys()):
            batch.delete(col_ref.document(stale_id))
        for doc_id, payload in desired.items():
            batch.set(col_ref.document(doc_id), payload)

    def _save_state(self) -> None:
        batch = self._db.batch()
        meta_ref = self._db.collection(self.META_COL).document(self.META_DOC)
        batch.set(
            meta_ref,
            {
                "next_trip_num": self._next_trip_num,
                "next_group_num": self._next_group_num,
                "next_event_num": self._next_event_num,
            },
        )
        self._sync_collection(
            batch,
            self.TRIPS_COL,
            {t.id: t.model_dump() for t in self._trips},
        )
        self._sync_collection(
            batch,
            self.GROUPS_COL,
            {g.group_id: g.model_dump() for g in self._groups},
        )
        self._sync_collection(
            batch,
            self.EVENTS_COL,
            {e.event_id: e.model_dump() for e in self._rebalance_log},
        )
        batch.commit()
