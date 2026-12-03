"use client";

import { useState } from "react";
import type { MatchGroup } from "@/lib/types";
import { ShieldCheck, XCircle } from "lucide-react";

interface GroupsPanelProps {
  groups: MatchGroup[];
  selectedGroupId: string | null;
  busyTripId: string | null;
  onSelectGroup: (groupId: string | null) => void;
  onCancelTrip: (tripId: string) => void;
}

export function GroupsPanel({
  groups,
  selectedGroupId,
  busyTripId,
  onSelectGroup,
  onCancelTrip,
}: GroupsPanelProps) {
  const [filter, setFilter] = useState<"all" | "carpool" | "cab_pool">("all");

  const visibleGroups =
    filter === "all" ? groups : groups.filter((g) => g.mode === filter);

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <div className="panel-title">Matched Groups ({groups.length})</div>
          <div className="panel-sub">
            Seat capacity, per-member detour checks, and 1-click cancellation test
          </div>
        </div>
        <div className="tabs">
          {(["all", "carpool", "cab_pool"] as const).map((tab) => (
            <button
              key={tab}
              className={`tab-btn ${filter === tab ? "active" : ""}`}
              onClick={() => setFilter(tab)}
            >
              {tab === "all" ? "All" : tab === "carpool" ? "Carpools" : "Cab Pools"}
            </button>
          ))}
        </div>
      </div>

      {visibleGroups.length === 0 ? (
        <div className="empty-state">
          No matched groups yet. Click <strong>Load 36 Rush Commutes</strong> or register trips and
          press <strong>Match Commutes</strong>.
        </div>
      ) : (
        <div className="groups-scroll">
          {visibleGroups.map((grp) => {
            const isSelected = selectedGroupId === grp.group_id;
            return (
              <div
                key={grp.group_id}
                className={`group-card ${isSelected ? "selected" : ""}`}
                onClick={() => onSelectGroup(isSelected ? null : grp.group_id)}
              >
                <div className="group-top">
                  <div className="group-badges">
                    <span className={`tag ${grp.mode === "carpool" ? "tag-carpool" : "tag-cab"}`}>
                      {grp.mode === "carpool" ? "Carpool" : "Cab Pool"} · {grp.group_id}
                    </span>
                    <span className="tag tag-rel">
                      <ShieldCheck size={12} /> {Math.round(grp.reliability_score * 100)}% reliable
                    </span>
                    <span className="tag tag-meta">Departs {grp.departure_time}</span>
                  </div>

                  {grp.driver_trip_id && (
                    <button
                      className="btn btn-danger btn-sm"
                      disabled={busyTripId === grp.driver_trip_id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCancelTrip(grp.driver_trip_id!);
                      }}
                    >
                      <XCircle size={13} />
                      {busyTripId === grp.driver_trip_id ? "Rebalancing..." : "Cancel Driver"}
                    </button>
                  )}
                </div>

                <div className="group-metrics">
                  <div>
                    <div className="metric-val">
                      {grp.seats_used} / {grp.seats_capacity} seats
                    </div>
                    <div className="metric-lbl">Capacity respected</div>
                  </div>
                  <div>
                    <div className="metric-val">+{grp.distance_saved_km.toFixed(1)} km</div>
                    <div className="metric-lbl">Distance saved</div>
                  </div>
                  <div>
                    <div className="metric-val">₹{Math.round(grp.cost_saved)}</div>
                    <div className="metric-lbl">Group cost saved</div>
                  </div>
                </div>

                <div className="stops-line">
                  {grp.route_stops.map((stop, i) => (
                    <span key={`${grp.group_id}-stop-${i}`} className="stop-chip">
                      {stop.label} ({stop.eta})
                    </span>
                  ))}
                </div>

                <div className="detour-list">
                  {grp.member_detours.map((md) => (
                    <div key={md.trip_id} className="detour-row">
                      <div className="detour-info">
                        <strong>{md.student_name}</strong>
                        <span className="tag tag-meta">{md.role}</span>
                        <span style={{ color: "var(--text-muted)" }}>
                          +{md.detour_km.toFixed(1)} / {md.max_detour_km.toFixed(1)} km max
                        </span>
                      </div>
                      {md.role !== "driver" && (
                        <button
                          className="btn btn-sm"
                          disabled={busyTripId === md.trip_id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCancelTrip(md.trip_id);
                          }}
                        >
                          Cancel Rider
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
