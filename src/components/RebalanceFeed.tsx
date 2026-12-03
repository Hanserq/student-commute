"use client";

import type { RebalanceEvent, Trip } from "@/lib/types";
import { AlertCircle } from "lucide-react";

interface RebalanceFeedProps {
  events: RebalanceEvent[];
  unmatchedTrips: Trip[];
}

export function RebalanceFeed({ events, unmatchedTrips }: RebalanceFeedProps) {
  return (
    <section className="editorial-panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading">Dispatch Chronicle</h2>
          <p className="panel-caption">
            Live cancellation re-matching log & strict-constraint outlier ledger
          </p>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="empty-box">
          No cancellations yet. Click <strong>Cancel Driver</strong> or{" "}
          <strong>Cancel Rider</strong> on any boarding pass to observe live rider rescue.
        </div>
      ) : (
        <div className="chronicle-list">
          {events.map((ev) => (
            <div key={ev.event_id} className="chronicle-item">
              <div className="chronicle-title">{ev.summary}</div>
              <div className="chronicle-steps">
                {ev.actions.map((act, idx) => (
                  <span key={`${ev.event_id}-act-${idx}`}>• {act.detail}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {unmatchedTrips.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="panel-caption" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <AlertCircle size={14} color="#b45309" />
            <span>Unmatched Outliers ({unmatchedTrips.length}) — Preserved solo to protect limits:</span>
          </div>
          {unmatchedTrips.map((t) => (
            <div key={t.id} className="outlier-item">
              <div>
                <strong>{t.student_name}</strong> ({t.role} · {t.origin.name} ·{" "}
                {t.earliest_departure}–{t.latest_departure})
              </div>
              <span style={{ color: "#92400e", fontWeight: 500 }}>{t.unmatched_reason}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
