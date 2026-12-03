import type {
  GroupMode,
  Location,
  MemberDetour,
  RouteStop,
  StopType,
  Trip,
  TripRole,
} from "./types.ts";

const EARTH_RADIUS_KM = 6371.0;
const URBAN_ROAD_FACTOR = 1.3;
const AVG_CITY_SPEED_KMH = 25.0;
const SAME_POINT_THRESHOLD_KM = 0.05;

export interface RouteEvaluation {
  departure_minutes: number;
  total_distance_km: number;
  route_stops: RouteStop[];
  member_detours: MemberDetour[];
  driver_detour_km: number;
  time_shift_mins: number;
  valid: boolean;
}

interface WayPoint {
  trip: Trip;
  stopType: StopType;
  location: Location;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180.0;
}

export function haversineKm(a: Location, b: Location): number {
  const lat1 = toRadians(a.lat);
  const lon1 = toRadians(a.lng);
  const lat2 = toRadians(b.lat);
  const lon2 = toRadians(b.lng);
  const dlat = lat2 - lat1;
  const dlon = lon2 - lon1;
  const sinDlat = Math.sin(dlat / 2.0);
  const sinDlon = Math.sin(dlon / 2.0);
  const h = sinDlat * sinDlat + Math.cos(lat1) * Math.cos(lat2) * sinDlon * sinDlon;
  return 2.0 * EARTH_RADIUS_KM * Math.asin(Math.min(1.0, Math.sqrt(h)));
}

export function roadDistanceKm(
  a: Location,
  b: Location,
  roadFactor = URBAN_ROAD_FACTOR
): number {
  const raw = haversineKm(a, b);
  if (raw < 1e-6) return 0.0;
  return round2(raw * roadFactor);
}

export function estimateMinutes(distanceKm: number, speedKmh = AVG_CITY_SPEED_KMH): number {
  if (distanceKm <= 0) return 0;
  return Math.round((distanceKm / speedKmh) * 60.0);
}

export function hhmmToMinutes(hhmm: string): number {
  const [hours, mins] = hhmm.split(":").map(Number);
  return hours * 60 + mins;
}

export function minutesToHhmm(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function computeSoloCost(distanceKm: number, role: TripRole): number {
  if (role === "driver") {
    return round2(Math.max(25.0, distanceKm * 8.0));
  }
  return round2(30.0 + distanceKm * 14.0);
}

export function computeSharedCost(sharedDistanceKm: number, mode: GroupMode): number {
  if (mode === "carpool") {
    return round2(Math.max(25.0, sharedDistanceKm * 8.0));
  }
  return round2(30.0 + sharedDistanceKm * 14.0);
}

function samePlace(a: Location, b: Location): boolean {
  return haversineKm(a, b) <= SAME_POINT_THRESHOLD_KM;
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const perm of permutations(rest)) {
      result.push([items[i], ...perm]);
    }
  }
  return result;
}

function generateIntermediateSequences(
  anchorTrip: Trip,
  passengers: Trip[],
  isDriverAnchor: boolean
): WayPoint[][] {
  const startWp: WayPoint = {
    trip: anchorTrip,
    stopType: "origin",
    location: anchorTrip.origin,
  };
  const endWp: WayPoint = {
    trip: anchorTrip,
    stopType: "dropoff",
    location: anchorTrip.destination,
  };

  const intermediate: WayPoint[] = [];
  for (const p of passengers) {
    if (!isDriverAnchor && p.id === anchorTrip.id) continue;
    if (!samePlace(p.origin, anchorTrip.origin)) {
      intermediate.push({ trip: p, stopType: "pickup", location: p.origin });
    }
    if (!samePlace(p.destination, anchorTrip.destination)) {
      intermediate.push({ trip: p, stopType: "dropoff", location: p.destination });
    }
  }

  if (intermediate.length <= 5) {
    const sequences: WayPoint[][] = [];
    for (const perm of permutations(intermediate)) {
      const picked = new Set<string>(
        passengers.filter((p) => samePlace(p.origin, anchorTrip.origin)).map((p) => p.id)
      );
      let validOrder = true;
      for (const wp of perm) {
        if (wp.stopType === "pickup") {
          picked.add(wp.trip.id);
        } else if (wp.stopType === "dropoff" && !picked.has(wp.trip.id)) {
          validOrder = false;
          break;
        }
      }
      if (validOrder) {
        sequences.push([startWp, ...perm, endWp]);
      }
    }
    return sequences;
  }

  // Greedy nearest-feasible order if > 5 intermediate stops
  const remaining = [...intermediate];
  const picked = new Set<string>(
    passengers.filter((p) => samePlace(p.origin, anchorTrip.origin)).map((p) => p.id)
  );
  const ordered: WayPoint[] = [startWp];
  while (remaining.length > 0) {
    const candidates = remaining.filter(
      (wp) => wp.stopType === "pickup" || picked.has(wp.trip.id)
    );
    const lastLoc = ordered[ordered.length - 1].location;
    let bestWp = candidates[0];
    let bestDist = roadDistanceKm(lastLoc, bestWp.location);
    for (let i = 1; i < candidates.length; i++) {
      const d = roadDistanceKm(lastLoc, candidates[i].location);
      if (d < bestDist) {
        bestDist = d;
        bestWp = candidates[i];
      }
    }
    ordered.push(bestWp);
    if (bestWp.stopType === "pickup") {
      picked.add(bestWp.trip.id);
    }
    const idx = remaining.indexOf(bestWp);
    remaining.splice(idx, 1);
  }
  ordered.push(endWp);
  return [ordered];
}

function evaluateStopSequence(
  anchorTrip: Trip,
  passengers: Trip[],
  sequence: WayPoint[],
  isDriverAnchor: boolean
): RouteEvaluation | null {
  const cumKm: number[] = [0.0];
  for (let i = 1; i < sequence.length; i++) {
    const legKm = roadDistanceKm(sequence[i - 1].location, sequence[i].location);
    cumKm.push(round2(cumKm[cumKm.length - 1] + legKm));
  }
  const totalKm = cumKm[cumKm.length - 1];

  const pickupIdx = new Map<string, number>();
  const dropoffIdx = new Map<string, number>();
  for (let idx = 0; idx < sequence.length; idx++) {
    const wp = sequence[idx];
    if (wp.stopType === "origin" && wp.trip.id === anchorTrip.id && !isDriverAnchor) {
      pickupIdx.set(wp.trip.id, idx);
    } else if (wp.stopType === "pickup") {
      pickupIdx.set(wp.trip.id, idx);
    } else if (wp.stopType === "dropoff") {
      dropoffIdx.set(wp.trip.id, idx);
    }
  }

  for (const p of passengers) {
    if (!pickupIdx.has(p.id) && samePlace(p.origin, sequence[0].location)) {
      pickupIdx.set(p.id, 0);
    }
    if (!dropoffIdx.has(p.id) && samePlace(p.destination, sequence[sequence.length - 1].location)) {
      dropoffIdx.set(p.id, sequence.length - 1);
    }
    const pIdx = pickupIdx.get(p.id);
    const dIdx = dropoffIdx.get(p.id);
    if (pIdx === undefined || dIdx === undefined || pIdx >= dIdx) {
      return null;
    }
  }

  let tMin = hhmmToMinutes(anchorTrip.earliest_departure);
  let tMax = hhmmToMinutes(anchorTrip.latest_departure);

  for (const p of passengers) {
    const pIdx = pickupIdx.get(p.id)!;
    const offsetMins = estimateMinutes(cumKm[pIdx]);
    const pMin = hhmmToMinutes(p.earliest_departure) - offsetMins;
    const pMax = hhmmToMinutes(p.latest_departure) - offsetMins;
    tMin = Math.max(tMin, pMin);
    tMax = Math.min(tMax, pMax);
    if (tMin > tMax) {
      return null;
    }
  }

  const anchorMid = Math.floor(
    (hhmmToMinutes(anchorTrip.earliest_departure) +
      hhmmToMinutes(anchorTrip.latest_departure)) /
      2
  );
  const departureMinutes = Math.min(Math.max(anchorMid, tMin), tMax);
  const timeShiftMins = Math.abs(departureMinutes - anchorMid);

  const memberDetours: MemberDetour[] = [];
  let driverDetourKm = 0.0;

  if (isDriverAnchor) {
    driverDetourKm = round2(Math.max(0.0, totalKm - anchorTrip.solo_distance_km));
    if (driverDetourKm > anchorTrip.max_detour_km + 1e-6) {
      return null;
    }
    memberDetours.push({
      trip_id: anchorTrip.id,
      student_name: anchorTrip.student_name,
      role: anchorTrip.role,
      solo_km: anchorTrip.solo_distance_km,
      shared_km: totalKm,
      detour_km: driverDetourKm,
      max_detour_km: anchorTrip.max_detour_km,
    });
  }

  for (const p of passengers) {
    const pIdx = pickupIdx.get(p.id)!;
    const dIdx = dropoffIdx.get(p.id)!;
    const pSharedKm = round2(cumKm[dIdx] - cumKm[pIdx]);
    const pDetourKm = round2(Math.max(0.0, pSharedKm - p.solo_distance_km));
    if (pDetourKm > p.max_detour_km + 1e-6) {
      return null;
    }
    memberDetours.push({
      trip_id: p.id,
      student_name: p.student_name,
      role: p.role,
      solo_km: p.solo_distance_km,
      shared_km: pSharedKm,
      detour_km: pDetourKm,
      max_detour_km: p.max_detour_km,
    });
  }

  const routeStops: RouteStop[] = sequence.map((wp, idx) => ({
    trip_id: wp.trip.id,
    student_name: wp.trip.student_name,
    type: wp.stopType,
    label: wp.location.name,
    lat: wp.location.lat,
    lng: wp.location.lng,
    eta: minutesToHhmm(departureMinutes + estimateMinutes(cumKm[idx])),
  }));

  return {
    departure_minutes: departureMinutes,
    total_distance_km: round2(totalKm),
    route_stops: routeStops,
    member_detours: memberDetours,
    driver_detour_km: driverDetourKm,
    time_shift_mins: timeShiftMins,
    valid: true,
  };
}

export function optimizeCarpoolRoute(driver: Trip, riders: Trip[]): RouteEvaluation | null {
  let best: RouteEvaluation | null = null;
  for (const seq of generateIntermediateSequences(driver, riders, true)) {
    const ev = evaluateStopSequence(driver, riders, seq, true);
    if (ev && (!best || ev.total_distance_km < best.total_distance_km)) {
      best = ev;
    }
  }
  return best;
}

export function optimizeCabPoolRoute(
  riders: Trip[]
): { anchor: Trip; evaluation: RouteEvaluation } | null {
  if (riders.length < 2) return null;
  let best: { anchor: Trip; evaluation: RouteEvaluation } | null = null;
  for (const anchor of riders) {
    for (const seq of generateIntermediateSequences(anchor, riders, false)) {
      const ev = evaluateStopSequence(anchor, riders, seq, false);
      if (ev && (!best || ev.total_distance_km < best.evaluation.total_distance_km)) {
        best = { anchor, evaluation: ev };
      }
    }
  }
  return best;
}
