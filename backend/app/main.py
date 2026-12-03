"""FastAPI service exposing all Student Commute Matcher endpoints."""

from __future__ import annotations

import os

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.auth import get_required_user, get_write_user, require_auth_enabled
from app.firebase_client import is_firebase_configured
from app.firestore_store import FirestoreStore
from app.models import (
    AuthenticatedUser,
    Location,
    MatchGroup,
    RebalanceEvent,
    SavingsSummary,
    ScenarioSnapshot,
    Trip,
    TripCreate,
    TripStatus,
)
from app.store import CommuteStore
from app.synthetic import CAMPUS_LOCATIONS


class CancelResponse(BaseModel):
    """Response returned when cancelling a trip and rebalancing affected riders."""

    event: RebalanceEvent
    snapshot: ScenarioSnapshot


def create_default_store() -> CommuteStore:
    """Select Firestore persistence when Firebase credentials exist, else in-memory."""
    if is_firebase_configured():
        return FirestoreStore()
    return CommuteStore()


def create_app(store: CommuteStore | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    app_store = store or create_default_store()
    app = FastAPI(
        title="Student Commute Matcher API",
        version="0.2.0",
        description=(
            "Backend API for registering student commutes, matching routes with "
            "seat/detour limits, rebalancing on cancellations, and proving savings "
            "with Firebase Google Auth and Firestore persistence."
        ),
    )

    raw_origins = os.getenv("ALLOWED_ORIGINS", "*")
    allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()] or ["*"]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict[str, str | bool]:
        return {
            "status": "ok",
            "storage": "firestore" if isinstance(app_store, FirestoreStore) else "memory",
            "firebase_configured": is_firebase_configured(),
            "require_auth": require_auth_enabled(),
        }

    @app.get("/auth/me", response_model=AuthenticatedUser)
    def auth_me(user: AuthenticatedUser = Depends(get_required_user)) -> AuthenticatedUser:
        """Verify Firebase Google Sign-In ID token and return student profile claims."""
        return user

    @app.get("/locations", response_model=dict[str, Location])
    def get_locations() -> dict[str, Location]:
        """Preset campus hubs and coordinates for frontend dropdowns and maps."""
        return CAMPUS_LOCATIONS

    @app.get("/state", response_model=ScenarioSnapshot)
    def get_state() -> ScenarioSnapshot:
        """Return all trips, matched groups, rebalance events, and savings metrics."""
        return app_store.snapshot()

    @app.post("/demo/seed", response_model=ScenarioSnapshot)
    def seed_demo(
        auto_match: bool = Query(
            default=True,
            description="Run route matching immediately after seeding 36 synthetic trips.",
        ),
        seed: int = Query(default=42, description="Deterministic RNG seed."),
        _user: AuthenticatedUser | None = Depends(get_write_user),
    ) -> ScenarioSnapshot:
        """Reset state and load the 36-student synthetic morning rush dataset."""
        return app_store.seed_demo(auto_match=auto_match, seed=seed)

    @app.post("/demo/reset", response_model=ScenarioSnapshot)
    def reset_demo(
        _user: AuthenticatedUser | None = Depends(get_write_user),
    ) -> ScenarioSnapshot:
        """Clear all trips, groups, and rebalance events."""
        return app_store.reset()

    @app.get("/trips", response_model=list[Trip])
    def list_trips(status: TripStatus | None = Query(default=None)) -> list[Trip]:
        """List registered trips, optionally filtered by status."""
        return app_store.list_trips(status=status)

    @app.post("/trips", response_model=Trip, status_code=201)
    def register_trip(
        payload: TripCreate,
        auto_match: bool = Query(
            default=False,
            description="If true, immediately attempt incremental matching for this trip.",
        ),
        user: AuthenticatedUser | None = Depends(get_write_user),
    ) -> Trip:
        """Challenge 1: Register a new student commute trip."""
        return app_store.add_trip(payload, auto_match=auto_match, user=user)

    @app.post("/match", response_model=ScenarioSnapshot)
    def match_commutes(
        incremental: bool = Query(
            default=False,
            description="Keep existing groups intact and only match unplaced trips.",
        ),
        _user: AuthenticatedUser | None = Depends(get_write_user),
    ) -> ScenarioSnapshot:
        """Challenges 2 & 3: Match compatible routes respecting seat and detour limits."""
        return app_store.run_match(incremental=incremental)

    @app.post("/trips/{trip_id}/cancel", response_model=CancelResponse)
    def cancel_trip(
        trip_id: str,
        _user: AuthenticatedUser | None = Depends(get_write_user),
    ) -> CancelResponse:
        """Challenge 4: Cancel a trip and automatically rebalance affected riders."""
        try:
            event, snapshot = app_store.cancel_trip(trip_id)
            return CancelResponse(event=event, snapshot=snapshot)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/groups", response_model=list[MatchGroup])
    def list_groups() -> list[MatchGroup]:
        """List all formed carpool and cab_pool groups."""
        return app_store.list_groups()

    @app.get("/savings", response_model=SavingsSummary)
    def get_savings() -> SavingsSummary:
        """Challenge 5: Return solo-vs-matched distance, cost, and gate congestion savings."""
        return app_store.snapshot().savings

    return app


app = create_app()
