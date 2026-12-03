"use client";

import type { RebalanceEvent, Trip } from "@/lib/types";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface RebalanceFeedProps {
  events: RebalanceEvent[];
  unmatchedTrips: Trip[];
}

export function RebalanceFeed({ events, unmatchedTrips }: RebalanceFeedProps) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <div className="panel-title">
            <RefreshCw size={16} color="#f59e0b" /> Rebalance Log & Unmatched Outliers
          </div>
          <div className="panel-sub">
            Challenge 4 — Automatic rescue of stranded riders after cancellations
          </div>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="empty-state">
          No cancellations yet. Click <strong>Cancel Driver</strong> or{" "}
          <strong>Cancel Rider</strong> on any matched group to watch live rebalancing.
        </div>
      ) : (
        <div className="feed-list">
          {events.map((ev) => (
            <div key={ev.event_id} className="event-card">
              <div className="event-summary">{ev.summary}</div>
              <div className="event-actions">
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
          <div className="panel-sub" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <AlertTriangle size={14} color="#f59e0b" />
            <span>Unmatched Trips ({unmatchedTrips.length}) — Kept solo to protect limits:</span>
          </div>
          {unmatchedTrips.map((t) => (
            <div key={t.id} className="unmatched-row">
              <div>
                <strong>{t.student_name}</strong> ({t.role} · {t.origin.name} ·{" "}
                {t.earliest_departure}–{t.latest_departure})
              </div>
              <span style={{ color: "#fcd34d" }}>{t.unmatched_reason}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
