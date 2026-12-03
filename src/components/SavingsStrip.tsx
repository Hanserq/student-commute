"use client";

import type { SavingsSummary } from "@/lib/types";
import { Car, Fuel, IndianRupee, Route } from "lucide-react";

interface SavingsStripProps {
  savings: SavingsSummary;
}

export function SavingsStrip({ savings }: SavingsStripProps) {
  const distRatio =
    savings.solo_total_distance_km > 0
      ? Math.round((savings.matched_total_distance_km / savings.solo_total_distance_km) * 100)
      : 100;
  const costRatio =
    savings.solo_total_cost > 0
      ? Math.round((savings.matched_total_cost / savings.solo_total_cost) * 100)
      : 100;
  const gateRatio =
    savings.vehicles_before > 0
      ? Math.round((savings.vehicles_after / savings.vehicles_before) * 100)
      : 100;

  return (
    <>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head">
            <span>Campus Gate Vehicles</span>
            <Car size={16} color="#10b981" />
          </div>
          <div className="kpi-value">
            {savings.vehicles_before} → {savings.vehicles_after}
          </div>
          <div className="kpi-sub">
            <span className="kpi-badge">-{savings.gate_congestion_reduction_pct}% traffic</span>
            <span>{savings.matched_students} matched students</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Distance Saved</span>
            <Route size={16} color="#38bdf8" />
          </div>
          <div className="kpi-value">{savings.distance_saved_km.toFixed(1)} km</div>
          <div className="kpi-sub">
            <span className="kpi-badge">-{savings.distance_saved_pct}%</span>
            <span>
              {savings.solo_total_distance_km.toFixed(0)} → {savings.matched_total_distance_km.toFixed(0)} km
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>Commute Cost Saved</span>
            <IndianRupee size={16} color="#a78bfa" />
          </div>
          <div className="kpi-value">₹{Math.round(savings.cost_saved).toLocaleString()}</div>
          <div className="kpi-sub">
            <span className="kpi-badge">-{savings.cost_saved_pct}%</span>
            <span>
              ₹{Math.round(savings.solo_total_cost).toLocaleString()} solo baseline
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-head">
            <span>CO₂ Emissions Avoided</span>
            <Fuel size={16} color="#f59e0b" />
          </div>
          <div className="kpi-value">{savings.co2_saved_kg.toFixed(1)} kg</div>
          <div className="kpi-sub">
            <span>{savings.unmatched_students} unmatched</span>
            <span>· {savings.cancelled_students} cancelled</span>
          </div>
        </div>
      </section>

      <section className="compare-panel" aria-label="Solo versus Matched Comparison">
        <div className="compare-item">
          <div className="compare-label">
            <span>Vehicles at Campus Gate (Solo vs Shared)</span>
            <strong>{gateRatio}% of solo</strong>
          </div>
          <div className="bar-track">
            <div className="bar-fill-matched" style={{ width: `${gateRatio}%` }} />
          </div>
        </div>
        <div className="compare-item">
          <div className="compare-label">
            <span>Total Distance Traveled (Solo vs Shared)</span>
            <strong>{distRatio}% of solo</strong>
          </div>
          <div className="bar-track">
            <div className="bar-fill-matched" style={{ width: `${distRatio}%` }} />
          </div>
        </div>
        <div className="compare-item">
          <div className="compare-label">
            <span>Total Commute Spend (Solo vs Shared)</span>
            <strong>{costRatio}% of solo</strong>
          </div>
          <div className="bar-track">
            <div className="bar-fill-matched" style={{ width: `${costRatio}%` }} />
          </div>
        </div>
      </section>
    </>
  );
}
