"use client";

import type { SavingsSummary } from "@/lib/types";
import { Car, IndianRupee, Leaf, Route } from "lucide-react";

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
  const treeEquiv = Math.max(1, Math.round(savings.co2_saved_kg / 0.6));

  return (
    <>
      <section className="kpi-strip">
        <div className="kpi-tile">
          <div className="kpi-label">
            <span>Campus Gate Load</span>
            <Car size={15} color="#1b4d3e" />
          </div>
          <div className="kpi-figure">
            {savings.vehicles_before} → {savings.vehicles_after}
          </div>
          <div className="kpi-foot">
            <span className="delta-chip">-{savings.gate_congestion_reduction_pct}% vehicles</span>
            <span>{savings.matched_students} paired students</span>
          </div>
        </div>

        <div className="kpi-tile cobalt">
          <div className="kpi-label">
            <span>Distance Avoided</span>
            <Route size={15} color="#1d4ed8" />
          </div>
          <div className="kpi-figure">{savings.distance_saved_km.toFixed(1)} km</div>
          <div className="kpi-foot">
            <span className="delta-chip">-{savings.distance_saved_pct}%</span>
            <span>
              {savings.solo_total_distance_km.toFixed(0)} → {savings.matched_total_distance_km.toFixed(0)} km
            </span>
          </div>
        </div>

        <div className="kpi-tile terracotta">
          <div className="kpi-label">
            <span>Student Spend Saved</span>
            <IndianRupee size={15} color="#d95d39" />
          </div>
          <div className="kpi-figure">₹{Math.round(savings.cost_saved).toLocaleString()}</div>
          <div className="kpi-foot">
            <span className="delta-chip warm">-{savings.cost_saved_pct}%</span>
            <span>₹{Math.round(savings.solo_total_cost).toLocaleString()} solo baseline</span>
          </div>
        </div>

        <div className="kpi-tile ochre">
          <div className="kpi-label">
            <span>Carbon Offset</span>
            <Leaf size={15} color="#b45309" />
          </div>
          <div className="kpi-figure">{savings.co2_saved_kg.toFixed(1)} kg</div>
          <div className="kpi-foot">
            <span>≈ {treeEquiv} trees&apos; daily uptake</span>
            <span>· {savings.cancelled_students} cancelled</span>
          </div>
        </div>
      </section>

      <section className="compare-strip" aria-label="Solo versus Shared Efficiency">
        <div className="compare-row">
          <div className="compare-meta">
            <span>Gate Vehicle Volume</span>
            <strong>{gateRatio}% of solo</strong>
          </div>
          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${gateRatio}%` }} />
          </div>
        </div>
        <div className="compare-row">
          <div className="compare-meta">
            <span>Total Road Kilometers</span>
            <strong>{distRatio}% of solo</strong>
          </div>
          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${distRatio}%` }} />
          </div>
        </div>
        <div className="compare-row">
          <div className="compare-meta">
            <span>Total Commute Expenditure</span>
            <strong>{costRatio}% of solo</strong>
          </div>
          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${costRatio}%` }} />
          </div>
        </div>
      </section>
    </>
  );
}
