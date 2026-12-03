"""Aggregate savings and campus gate congestion metrics."""

from __future__ import annotations

from app.models import MatchGroup, SavingsSummary, Trip
from app.routing import compute_shared_cost

CO2_KG_PER_KM = 0.192


def compute_savings(trips: list[Trip], groups: list[MatchGroup]) -> SavingsSummary:
    """Compare solo-commute baseline against matched commute groups."""
    cancelled_trips = [t for t in trips if t.status == "cancelled"]
    non_cancelled = [t for t in trips if t.status != "cancelled"]
    matched_trips = [t for t in non_cancelled if t.status == "matched"]
    unmatched_trips = [t for t in non_cancelled if t.status != "matched"]

    solo_total_distance_km = round(sum(t.solo_distance_km for t in non_cancelled), 2)
    solo_total_cost = round(sum(t.solo_cost for t in non_cancelled), 2)

    grouped_distance_km = sum(g.shared_route_km for g in groups)
    unmatched_distance_km = sum(t.solo_distance_km for t in unmatched_trips)
    matched_total_distance_km = round(grouped_distance_km + unmatched_distance_km, 2)

    grouped_cost = sum(compute_shared_cost(g.shared_route_km, g.mode) for g in groups)
    unmatched_cost = sum(t.solo_cost for t in unmatched_trips)
    matched_total_cost = round(grouped_cost + unmatched_cost, 2)

    distance_saved_km = round(max(0.0, solo_total_distance_km - matched_total_distance_km), 2)
    distance_saved_pct = (
        round((distance_saved_km / solo_total_distance_km) * 100.0, 1)
        if solo_total_distance_km > 0
        else 0.0
    )

    cost_saved = round(max(0.0, solo_total_cost - matched_total_cost), 2)
    cost_saved_pct = (
        round((cost_saved / solo_total_cost) * 100.0, 1)
        if solo_total_cost > 0
        else 0.0
    )

    vehicles_before = len(non_cancelled)
    vehicles_after = len(groups) + len(unmatched_trips)
    gate_congestion_reduction_pct = (
        round(((vehicles_before - vehicles_after) / vehicles_before) * 100.0, 1)
        if vehicles_before > 0
        else 0.0
    )

    co2_saved_kg = round(distance_saved_km * CO2_KG_PER_KM, 2)

    return SavingsSummary(
        currency="INR",
        total_students=len(non_cancelled),
        matched_students=len(matched_trips),
        unmatched_students=len(unmatched_trips),
        cancelled_students=len(cancelled_trips),
        solo_total_distance_km=solo_total_distance_km,
        matched_total_distance_km=matched_total_distance_km,
        distance_saved_km=distance_saved_km,
        distance_saved_pct=distance_saved_pct,
        solo_total_cost=solo_total_cost,
        matched_total_cost=matched_total_cost,
        cost_saved=cost_saved,
        cost_saved_pct=cost_saved_pct,
        vehicles_before=vehicles_before,
        vehicles_after=vehicles_after,
        gate_congestion_reduction_pct=gate_congestion_reduction_pct,
        co2_saved_kg=co2_saved_kg,
    )
