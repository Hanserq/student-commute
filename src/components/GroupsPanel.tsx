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
    <section className="editorial-panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading">Matched Boarding Passes ({groups.length})</h2>
          <p className="panel-caption">
            Seat occupancy, per-member detour meters, and live cancellation rebalancing
          </p>
        </div>
        <div className="seg-tabs">
          {(["all", "carpool", "cab_pool"] as const).map((tab) => (
            <button
              key={tab}
              className={`seg-btn ${filter === tab ? "active" : ""}`}
              onClick={() => setFilter(tab)}
            >
              {tab === "all" ? "All" : tab === "carpool" ? "Carpools" : "Cab Pools"}
            </button>
          ))}
        </div>
      </div>

      {visibleGroups.length === 0 ? (
        <div className="empty-box">
          No matched groups yet. Click <strong>Load 36 Rush Commutes</strong> or register trips and
          press <strong>Match Routes</strong>.
        </div>
      ) : (
        <div className="ticket-list">
          {visibleGroups.map((grp) => {
            const isSelected = selectedGroupId === grp.group_id;
            const isCab = grp.mode === "cab_pool";
            return (
              <div
                key={grp.group_id}
                className={`ticket-card ${isCab ? "cab" : ""} ${isSelected ? "selected" : ""}`}
                onClick={() => onSelectGroup(isSelected ? null : grp.group_id)}
              >
                <div className="ticket-top">
                  <div className="ticket-badges">
                    <span className={`pill-tag ${isCab ? "pill-terracotta" : "pill-forest"}`}>
                      {isCab ? "CAB POOL" : "CARPOOL"} · {grp.group_id.toUpperCase()}
                    </span>
                    <span className="pill-tag pill-cobalt">DEP {grp.departure_time}</span>
                    <span className="pill-tag pill-neutral">
                      <ShieldCheck size={12} /> {Math.round(grp.reliability_score * 100)}% match
                    </span>
                  </div>

                  {grp.driver_trip_id && (
                    <button
                      className="btn btn-danger-outline btn-sm"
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

                <div className="ticket-stats">
                  <div>
                    <div className="stat-num">
                      {grp.seats_used} / {grp.seats_capacity} seats
                    </div>
                    <div className="seat-dots" aria-label={`${grp.seats_used} of ${grp.seats_capacity} seats used`}>
                      {Array.from({ length: grp.seats_capacity }).map((_, i) => (
                        <span
                          key={i}
                          className={`seat-dot ${isCab ? "cab" : ""} ${i < grp.seats_used ? "filled" : ""}`}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="stat-num">+{grp.distance_saved_km.toFixed(1)} km</div>
                    <div className="stat-cap">Distance saved</div>
                  </div>
                  <div>
                    <div className="stat-num">₹{Math.round(grp.cost_saved)}</div>
                    <div className="stat-cap">Group savings</div>
                  </div>
                </div>

                <div className="route-rail">
                  {grp.route_stops.map((stop, i) => (
                    <span key={`${grp.group_id}-stop-${i}`} className="rail-stop">
                      {stop.label} · {stop.eta}
                    </span>
                  ))}
                </div>

                <div className="member-rows">
                  {grp.member_detours.map((md) => (
                    <div key={md.trip_id} className="member-row">
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <strong>{md.student_name}</strong>
                        <span className="pill-tag pill-neutral">{md.role}</span>
                        <span style={{ color: "var(--ink-soft)" }}>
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
