export type TripRole = "driver" | "rider" | "cab_pool";
export type TripDirection = "to_campus" | "from_campus";
export type TripStatus = "active" | "matched" | "needs_rebalance" | "cancelled";
export type GroupMode = "carpool" | "cab_pool";
export type StopType = "origin" | "pickup" | "dropoff";
export type RebalanceActionType =
  | "moved"
  | "formed_cab_pool"
  | "reoptimized"
  | "unmatched"
  | "cancelled";

export interface Location {
  name: string;
  lat: number;
  lng: number;
}

export interface TripCreate {
  student_name: string;
  role: TripRole;
  direction?: TripDirection;
  origin: Location;
  destination: Location;
  earliest_departure: string;
  latest_departure: string;
  seats_available?: number;
  seats_needed?: number;
  max_detour_km?: number;
  days?: string[];
}

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  name: string | null;
  picture: string | null;
  provider: string;
}

export interface Trip {
  id: string;
  student_name: string;
  role: TripRole;
  direction: TripDirection;
  origin: Location;
  destination: Location;
  earliest_departure: string;
  latest_departure: string;
  seats_available: number;
  seats_needed: number;
  max_detour_km: number;
  days: string[];
  status: TripStatus;
  group_id: string | null;
  solo_distance_km: number;
  solo_cost: number;
  unmatched_reason: string | null;
  user_uid: string | null;
  user_email: string | null;
}

export interface RouteStop {
  trip_id: string;
  student_name: string;
  type: StopType;
  label: string;
  lat: number;
  lng: number;
  eta: string;
}

export interface MemberDetour {
  trip_id: string;
  student_name: string;
  role: TripRole;
  solo_km: number;
  shared_km: number;
  detour_km: number;
  max_detour_km: number;
}

export interface MatchGroup {
  group_id: string;
  mode: GroupMode;
  direction: TripDirection;
  driver_trip_id: string | null;
  rider_trip_ids: string[];
  departure_time: string;
  route_stops: RouteStop[];
  member_detours: MemberDetour[];
  seats_used: number;
  seats_capacity: number;
  driver_detour_km: number;
  solo_total_km: number;
  shared_route_km: number;
  distance_saved_km: number;
  cost_saved: number;
  reliability_score: number;
  match_reasons: string[];
}

export interface RebalanceAction {
  trip_id: string;
  student_name: string;
  action: RebalanceActionType;
  from_group_id: string | null;
  to_group_id: string | null;
  detail: string;
}

export interface RebalanceEvent {
  event_id: string;
  timestamp: string;
  cancelled_trip_id: string;
  cancelled_student_name: string;
  cancelled_role: TripRole;
  summary: string;
  actions: RebalanceAction[];
  reassigned_trip_ids: string[];
  fallback_group_ids: string[];
  unmatched_trip_ids: string[];
}

export interface SavingsSummary {
  currency: string;
  total_students: number;
  matched_students: number;
  unmatched_students: number;
  cancelled_students: number;
  solo_total_distance_km: number;
  matched_total_distance_km: number;
  distance_saved_km: number;
  distance_saved_pct: number;
  solo_total_cost: number;
  matched_total_cost: number;
  cost_saved: number;
  cost_saved_pct: number;
  vehicles_before: number;
  vehicles_after: number;
  gate_congestion_reduction_pct: number;
  co2_saved_kg: number;
}

export interface ScenarioSnapshot {
  storage: "firestore" | "memory";
  trips: Trip[];
  groups: MatchGroup[];
  unmatched_trips: Trip[];
  rebalance_log: RebalanceEvent[];
  savings: SavingsSummary;
}

const HHMM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export interface NormalizedTripCreate {
  student_name: string;
  role: TripRole;
  direction: TripDirection;
  origin: Location;
  destination: Location;
  earliest_departure: string;
  latest_departure: string;
  seats_available: number;
  seats_needed: number;
  max_detour_km: number;
  days: string[];
}

export function validateTripCreate(input: TripCreate): NormalizedTripCreate {
  const name = (input.student_name ?? "").trim();
  if (!name || name.length > 80) {
    throw new Error("student_name must be between 1 and 80 characters.");
  }
  if (!["driver", "rider", "cab_pool"].includes(input.role)) {
    throw new Error("role must be 'driver', 'rider', or 'cab_pool'.");
  }
  const direction: TripDirection = input.direction ?? "to_campus";
  if (!["to_campus", "from_campus"].includes(direction)) {
    throw new Error("direction must be 'to_campus' or 'from_campus'.");
  }
  if (!input.origin || !input.destination) {
    throw new Error("origin and destination are required.");
  }
  if (!HHMM_RE.test(input.earliest_departure) || !HHMM_RE.test(input.latest_departure)) {
    throw new Error("Times must be in 24-hour HH:MM format (e.g. '08:15').");
  }
  if (input.earliest_departure > input.latest_departure) {
    throw new Error("earliest_departure must be <= latest_departure.");
  }

  let seatsAvailable = Number(input.seats_available ?? 0);
  let seatsNeeded = Number(input.seats_needed ?? (input.role === "driver" ? 0 : 1));
  if (input.role === "driver") {
    if (!Number.isInteger(seatsAvailable) || seatsAvailable < 1 || seatsAvailable > 8) {
      throw new Error("Drivers must offer between 1 and 8 seats.");
    }
    seatsNeeded = 0;
  } else {
    if (!Number.isInteger(seatsNeeded) || seatsNeeded < 1 || seatsNeeded > 6) {
      throw new Error("Riders and cab_pool trips must need between 1 and 6 seats.");
    }
    seatsAvailable = 0;
  }

  const maxDetour = Number(input.max_detour_km ?? 2.5);
  if (Number.isNaN(maxDetour) || maxDetour < 0 || maxDetour > 50) {
    throw new Error("max_detour_km must be between 0 and 50.");
  }

  const rawDays = Array.isArray(input.days) ? input.days : ["Mon", "Wed", "Fri"];
  const normalizedDays = Array.from(
    new Set(
      rawDays
        .map((d) => d.trim())
        .filter(Boolean)
        .map((d) => d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase())
    )
  );

  return {
    student_name: name,
    role: input.role,
    direction,
    origin: {
      name: input.origin.name.trim(),
      lat: Number(input.origin.lat),
      lng: Number(input.origin.lng),
    },
    destination: {
      name: input.destination.name.trim(),
      lat: Number(input.destination.lat),
      lng: Number(input.destination.lng),
    },
    earliest_departure: input.earliest_departure,
    latest_departure: input.latest_departure,
    seats_available: seatsAvailable,
    seats_needed: seatsNeeded,
    max_detour_km: maxDetour,
    days: normalizedDays.length > 0 ? normalizedDays : ["Mon", "Wed", "Fri"],
  };
}
