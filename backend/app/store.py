"""Thread-safe state store for Student Commute Matcher (in-memory or Firestore)."""

from __future__ import annotations

from threading import RLock

from app.matcher import match_trips
from app.models import (
    AuthenticatedUser,
    MatchGroup,
    RebalanceEvent,
    ScenarioSnapshot,
    Trip,
    TripCreate,
)
from app.rebalancer import cancel_and_rebalance
from app.routing import compute_solo_cost, road_distance_km
from app.savings import compute_savings
from app.synthetic import generate_synthetic_trips


class CommuteStore:
    """In-memory state container with hooks for Firestore persistence."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._trips: list[Trip] = []
        self._groups: list[MatchGroup] = []
        self._rebalance_log: list[RebalanceEvent] = []
        self._next_trip_num: int = 1
        self._next_group_num: int = 1
        self._next_event_num: int = 1

    def _load_state(self) -> None:
        """Override in persistent subclasses to load latest state."""

    def _save_state(self) -> None:
        """Override in persistent subclasses to persist mutated state."""

    def reset(self) -> ScenarioSnapshot:
        """Clear all trips, groups, and rebalance events."""
        with self._lock:
            self._trips = []
            self._groups = []
            self._rebalance_log = []
            self._next_trip_num = 1
            self._next_group_num = 1
            self._next_event_num = 1
            self._save_state()
            return self._build_snapshot_locked()

    def _build_trip(
        self,
        payload: TripCreate,
        user: AuthenticatedUser | None = None,
    ) -> Trip:
        solo_km = road_distance_km(payload.origin, payload.destination)
        solo_cost = compute_solo_cost(solo_km, payload.role)
        trip_id = f"trip-{self._next_trip_num:02d}"
        self._next_trip_num += 1
        return Trip(
            **payload.model_dump(),
            id=trip_id,
            status="active",
            group_id=None,
            solo_distance_km=solo_km,
            solo_cost=solo_cost,
            unmatched_reason=None,
            user_uid=user.uid if user else None,
            user_email=user.email if user else None,
        )

    def add_trip(
        self,
        payload: TripCreate,
        auto_match: bool = False,
        user: AuthenticatedUser | None = None,
    ) -> Trip:
        """Register a new trip and optionally run incremental matching."""
        with self._lock:
            self._load_state()
            trip = self._build_trip(payload, user=user)
            self._trips.append(trip)
            if auto_match:
                self._groups, self._next_group_num = match_trips(
                    self._trips,
                    existing_groups=self._groups,
                    incremental=True,
                    next_group_num=self._next_group_num,
                )
            self._save_state()
            return trip.model_copy(deep=True)

    def seed_demo(self, auto_match: bool = True, seed: int = 42) -> ScenarioSnapshot:
        """Reset state and load the deterministic 36-student synthetic rush dataset."""
        with self._lock:
            self._trips = []
            self._groups = []
            self._rebalance_log = []
            self._next_trip_num = 1
            self._next_group_num = 1
            self._next_event_num = 1
            for spec in generate_synthetic_trips(seed=seed):
                self._trips.append(self._build_trip(spec))
            if auto_match:
                self._groups, self._next_group_num = match_trips(
                    self._trips,
                    existing_groups=None,
                    incremental=False,
                    next_group_num=1,
                )
            self._save_state()
            return self._build_snapshot_locked()

    def run_match(self, incremental: bool = False) -> ScenarioSnapshot:
        """Run route matching on active trips."""
        with self._lock:
            self._load_state()
            self._groups, self._next_group_num = match_trips(
                self._trips,
                existing_groups=self._groups if incremental else None,
                incremental=incremental,
                next_group_num=self._next_group_num if incremental else 1,
            )
            self._save_state()
            return self._build_snapshot_locked()

    def cancel_trip(self, trip_id: str) -> tuple[RebalanceEvent, ScenarioSnapshot]:
        """Cancel a trip and rebalance any affected riders."""
        with self._lock:
            self._load_state()
            updated_groups, event, next_grp = cancel_and_rebalance(
                trip_id=trip_id,
                trips=self._trips,
                groups=self._groups,
                next_group_num=self._next_group_num,
                event_num=self._next_event_num,
            )
            self._groups = updated_groups
            self._next_group_num = next_grp
            self._next_event_num += 1
            self._rebalance_log.insert(0, event)
            self._save_state()
            return event.model_copy(deep=True), self._build_snapshot_locked()

    def list_trips(self, status: str | None = None) -> list[Trip]:
        with self._lock:
            self._load_state()
            items = self._trips if status is None else [t for t in self._trips if t.status == status]
            return [t.model_copy(deep=True) for t in items]

    def list_groups(self) -> list[MatchGroup]:
        with self._lock:
            self._load_state()
            return [g.model_copy(deep=True) for g in self._groups]

    def get_savings(self) -> ScenarioSnapshot:
        return self.snapshot()

    def _build_snapshot_locked(self) -> ScenarioSnapshot:
        trips_copy = [t.model_copy(deep=True) for t in self._trips]
        groups_copy = [g.model_copy(deep=True) for g in self._groups]
        unmatched = [
            t for t in trips_copy if t.status in ("active", "needs_rebalance")
        ]
        rebalance_copy = [e.model_copy(deep=True) for e in self._rebalance_log]
        savings = compute_savings(trips_copy, groups_copy)
        return ScenarioSnapshot(
            trips=trips_copy,
            groups=groups_copy,
            unmatched_trips=unmatched,
            rebalance_log=rebalance_copy,
            savings=savings,
        )

    def snapshot(self) -> ScenarioSnapshot:
        """Return a deep-copied full state snapshot with current savings."""
        with self._lock:
            self._load_state()
            return self._build_snapshot_locked()
