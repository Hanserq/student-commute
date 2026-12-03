"""Core Pydantic schemas for Student Commute Matcher."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

TripRole = Literal["driver", "rider", "cab_pool"]
TripDirection = Literal["to_campus", "from_campus"]
TripStatus = Literal["active", "matched", "needs_rebalance", "cancelled"]
GroupMode = Literal["carpool", "cab_pool"]
StopType = Literal["origin", "pickup", "dropoff"]
RebalanceActionType = Literal[
    "moved",
    "formed_cab_pool",
    "reoptimized",
    "unmatched",
    "cancelled",
]

_HHMM_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


class Location(BaseModel):
    """Geographic location with human-readable landmark label."""

    name: str = Field(..., min_length=1, max_length=100)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)


class TripCreate(BaseModel):
    """Request payload for registering a new student commute trip."""

    student_name: str = Field(..., min_length=1, max_length=80)
    role: TripRole
    direction: TripDirection = "to_campus"
    origin: Location
    destination: Location
    earliest_departure: str = Field(..., description="24-hour HH:MM start of window")
    latest_departure: str = Field(..., description="24-hour HH:MM end of window")
    seats_available: int = Field(default=0, ge=0, le=8)
    seats_needed: int = Field(default=1, ge=0, le=6)
    max_detour_km: float = Field(default=2.5, ge=0.0, le=50.0)
    days: list[str] = Field(default_factory=lambda: ["Mon", "Wed", "Fri"])

    @field_validator("earliest_departure", "latest_departure")
    @classmethod
    def validate_hhmm(cls, value: str) -> str:
        if not _HHMM_RE.match(value):
            raise ValueError("Time must be in 24-hour HH:MM format (e.g. '08:15').")
        return value

    @field_validator("days")
    @classmethod
    def normalize_days(cls, value: list[str]) -> list[str]:
        cleaned = [day.strip().title()[:3] for day in value if day.strip()]
        return list(dict.fromkeys(cleaned)) or ["Mon", "Wed", "Fri"]

    @model_validator(mode="after")
    def validate_role_and_window(self) -> TripCreate:
        if self.earliest_departure > self.latest_departure:
            raise ValueError("earliest_departure must be <= latest_departure.")
        if self.role == "driver":
            if self.seats_available < 1:
                raise ValueError("Drivers must offer at least 1 seat (seats_available >= 1).")
            self.seats_needed = 0
        else:
            if self.seats_needed < 1:
                raise ValueError("Riders and cab_pool trips must need at least 1 seat.")
            self.seats_available = 0
        return self


class AuthenticatedUser(BaseModel):
    """Verified Firebase user identity (Google Sign-In)."""

    uid: str
    email: str | None = None
    name: str | None = None
    picture: str | None = None
    provider: str = "google.com"


class Trip(TripCreate):
    """Registered trip stored in the commute matcher."""

    id: str
    status: TripStatus = "active"
    group_id: str | None = None
    solo_distance_km: float
    solo_cost: float
    unmatched_reason: str | None = None
    user_uid: str | None = None
    user_email: str | None = None


class RouteStop(BaseModel):
    """Ordered stop along a matched group's route."""

    trip_id: str
    student_name: str
    type: StopType
    label: str
    lat: float
    lng: float
    eta: str


class MemberDetour(BaseModel):
    """Detour accounting for a single student in a matched group."""

    trip_id: str
    student_name: str
    role: TripRole
    solo_km: float
    shared_km: float
    detour_km: float
    max_detour_km: float


class MatchGroup(BaseModel):
    """Matched commute group satisfying seat, time-window, and detour constraints."""

    group_id: str
    mode: GroupMode
    direction: TripDirection
    driver_trip_id: str | None = None
    rider_trip_ids: list[str]
    departure_time: str
    route_stops: list[RouteStop]
    member_detours: list[MemberDetour]
    seats_used: int
    seats_capacity: int
    driver_detour_km: float
    solo_total_km: float
    shared_route_km: float
    distance_saved_km: float
    cost_saved: float
    reliability_score: float
    match_reasons: list[str] = Field(default_factory=list)


class RebalanceAction(BaseModel):
    """Single atomic outcome during cancellation rebalancing."""

    trip_id: str
    student_name: str
    action: RebalanceActionType
    from_group_id: str | None = None
    to_group_id: str | None = None
    detail: str


class RebalanceEvent(BaseModel):
    """Audit event emitted whenever a trip is cancelled and groups rebalance."""

    event_id: str
    timestamp: str
    cancelled_trip_id: str
    cancelled_student_name: str
    cancelled_role: TripRole
    summary: str
    actions: list[RebalanceAction]
    reassigned_trip_ids: list[str]
    fallback_group_ids: list[str]
    unmatched_trip_ids: list[str]


class SavingsSummary(BaseModel):
    """Aggregate solo-vs-matched distance, cost, CO2, and gate congestion metrics."""

    currency: str = "INR"
    total_students: int
    matched_students: int
    unmatched_students: int
    cancelled_students: int
    solo_total_distance_km: float
    matched_total_distance_km: float
    distance_saved_km: float
    distance_saved_pct: float
    solo_total_cost: float
    matched_total_cost: float
    cost_saved: float
    cost_saved_pct: float
    vehicles_before: int
    vehicles_after: int
    gate_congestion_reduction_pct: float
    co2_saved_kg: float


class ScenarioSnapshot(BaseModel):
    """Unified state snapshot for frontend synchronization."""

    trips: list[Trip]
    groups: list[MatchGroup]
    unmatched_trips: list[Trip]
    rebalance_log: list[RebalanceEvent]
    savings: SavingsSummary
