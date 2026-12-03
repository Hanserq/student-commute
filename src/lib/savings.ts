import { computeSharedCost } from "./routing.ts";
import type { MatchGroup, SavingsSummary, Trip } from "./types.ts";

const CO2_KG_PER_KM = 0.192;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeSavings(trips: Trip[], groups: MatchGroup[]): SavingsSummary {
  const cancelledTrips = trips.filter((t) => t.status === "cancelled");
  const nonCancelled = trips.filter((t) => t.status !== "cancelled");
  const matchedTrips = nonCancelled.filter((t) => t.status === "matched");
  const unmatchedTrips = nonCancelled.filter((t) => t.status !== "matched");

  const soloTotalDistanceKm = round2(
    nonCancelled.reduce((sum, t) => sum + t.solo_distance_km, 0)
  );
  const soloTotalCost = round2(nonCancelled.reduce((sum, t) => sum + t.solo_cost, 0));

  const groupedDist = groups.reduce((sum, g) => sum + g.shared_route_km, 0);
  const unmatchedDist = unmatchedTrips.reduce((sum, t) => sum + t.solo_distance_km, 0);
  const matchedTotalDistanceKm = round2(groupedDist + unmatchedDist);

  const groupedCost = groups.reduce(
    (sum, g) => sum + computeSharedCost(g.shared_route_km, g.mode),
    0
  );
  const unmatchedCost = unmatchedTrips.reduce((sum, t) => sum + t.solo_cost, 0);
  const matchedTotalCost = round2(groupedCost + unmatchedCost);

  const distanceSavedKm = round2(Math.max(0.0, soloTotalDistanceKm - matchedTotalDistanceKm));
  const distanceSavedPct =
    soloTotalDistanceKm > 0 ? round1((distanceSavedKm / soloTotalDistanceKm) * 100.0) : 0.0;

  const costSaved = round2(Math.max(0.0, soloTotalCost - matchedTotalCost));
  const costSavedPct = soloTotalCost > 0 ? round1((costSaved / soloTotalCost) * 100.0) : 0.0;

  const vehiclesBefore = nonCancelled.length;
  const vehiclesAfter = groups.length + unmatchedTrips.length;
  const gateReductionPct =
    vehiclesBefore > 0
      ? round1(((vehiclesBefore - vehiclesAfter) / vehiclesBefore) * 100.0)
      : 0.0;

  const co2SavedKg = round2(distanceSavedKm * CO2_KG_PER_KM);

  return {
    currency: "INR",
    total_students: nonCancelled.length,
    matched_students: matchedTrips.length,
    unmatched_students: unmatchedTrips.length,
    cancelled_students: cancelledTrips.length,
    solo_total_distance_km: soloTotalDistanceKm,
    matched_total_distance_km: matchedTotalDistanceKm,
    distance_saved_km: distanceSavedKm,
    distance_saved_pct: distanceSavedPct,
    solo_total_cost: soloTotalCost,
    matched_total_cost: matchedTotalCost,
    cost_saved: costSaved,
    cost_saved_pct: costSavedPct,
    vehicles_before: vehiclesBefore,
    vehicles_after: vehiclesAfter,
    gate_congestion_reduction_pct: gateReductionPct,
    co2_saved_kg: co2SavedKg,
  };
}
