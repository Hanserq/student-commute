"use client";

import type { Location, MatchGroup, Trip } from "@/lib/types";

interface CommuteMapProps {
  locations: Record<string, Location>;
  groups: MatchGroup[];
  unmatchedTrips: Trip[];
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string | null) => void;
}

const ROUTE_COLORS = [
  "#38bdf8",
  "#10b981",
  "#a78bfa",
  "#f59e0b",
  "#ec4899",
  "#22d3ee",
  "#34d399",
  "#fb7185",
];

const SVG_W = 720;
const SVG_H = 410;
const PAD_X = 64;
const PAD_Y = 44;

const MIN_LAT = 28.505;
const MAX_LAT = 28.688;
const MIN_LNG = 77.175;
const MAX_LNG = 77.262;

function project(lat: number, lng: number): { x: number; y: number } {
  const nx = (lng - MIN_LNG) / (MAX_LNG - MIN_LNG);
  const ny = (lat - MIN_LAT) / (MAX_LAT - MIN_LAT);
  return {
    x: PAD_X + Math.max(0, Math.min(1, nx)) * (SVG_W - PAD_X * 2),
    y: SVG_H - PAD_Y - Math.max(0, Math.min(1, ny)) * (SVG_H - PAD_Y * 2),
  };
}

export function CommuteMap({
  locations,
  groups,
  unmatchedTrips,
  selectedGroupId,
  onSelectGroup,
}: CommuteMapProps) {
  const selectedGroup = groups.find((g) => g.group_id === selectedGroupId) ?? null;

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <div className="panel-title">Campus Corridor Route Map</div>
          <div className="panel-sub">
            En-route pickups, shared cabs, and Campus Main Gate convergence
          </div>
        </div>
        {selectedGroup && (
          <button className="btn btn-sm" onClick={() => onSelectGroup(null)}>
            Show All Routes
          </button>
        )}
      </div>

      <div className="map-frame">
        <svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} className="map-svg" role="img" aria-label="Campus commute routes map">
          {/* Subtle grid */}
          {[0.25, 0.5, 0.75].map((t) => (
            <g key={t} opacity={0.14}>
              <line
                x1={0}
                y1={SVG_H * t}
                x2={SVG_W}
                y2={SVG_H * t}
                stroke="#94a3b8"
                strokeDasharray="4 6"
              />
              <line
                x1={SVG_W * t}
                y1={0}
                x2={SVG_W * t}
                y2={SVG_H}
                stroke="#94a3b8"
                strokeDasharray="4 6"
              />
            </g>
          ))}

          {/* Group polylines */}
          {groups.map((grp, idx) => {
            const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
            const isSelected = selectedGroupId === grp.group_id;
            const dimmed = selectedGroupId !== null && !isSelected;
            const points = grp.route_stops
              .map((s) => {
                const pt = project(s.lat, s.lng);
                return `${pt.x},${pt.y}`;
              })
              .join(" ");

            return (
              <g
                key={grp.group_id}
                style={{ cursor: "pointer" }}
                onClick={() => onSelectGroup(isSelected ? null : grp.group_id)}
              >
                <polyline
                  points={points}
                  fill="none"
                  stroke={color}
                  strokeWidth={isSelected ? 4.5 : 2.5}
                  strokeDasharray={grp.mode === "cab_pool" ? "7 5" : undefined}
                  opacity={dimmed ? 0.16 : isSelected ? 1 : 0.72}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {grp.route_stops.map((stop, sIdx) => {
                  const pt = project(stop.lat, stop.lng);
                  if (stop.type === "dropoff" && stop.label === "Campus Main Gate") {
                    return null;
                  }
                  return (
                    <circle
                      key={`${grp.group_id}-${sIdx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 6 : 4}
                      fill={color}
                      stroke="#080d18"
                      strokeWidth={1.5}
                      opacity={dimmed ? 0.2 : 0.95}
                    >
                      <title>{`${stop.student_name} (${stop.type}) @ ${stop.label} — ETA ${stop.eta}`}</title>
                    </circle>
                  );
                })}
              </g>
            );
          })}

          {/* Unmatched outlier pins */}
          {unmatchedTrips.map((t) => {
            const pt = project(t.origin.lat, t.origin.lng);
            return (
              <g key={t.id} opacity={selectedGroupId ? 0.35 : 0.9}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={5}
                  fill="#f59e0b"
                  stroke="#080d18"
                  strokeWidth={1.5}
                >
                  <title>{`Unmatched: ${t.student_name} — ${t.unmatched_reason ?? ""}`}</title>
                </circle>
              </g>
            );
          })}

          {/* Campus hub landmarks */}
          {Object.entries(locations).map(([key, loc]) => {
            const pt = project(loc.lat, loc.lng);
            const isGate = key === "campus_gate";
            return (
              <g key={key}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isGate ? 10 : 5.5}
                  fill={isGate ? "#10b981" : "#1e293b"}
                  stroke={isGate ? "#ecfdf5" : "#64748b"}
                  strokeWidth={isGate ? 2.5 : 1.5}
                />
                <text
                  x={isGate ? pt.x - 122 : pt.x + 9}
                  y={isGate ? pt.y - 12 : pt.y + 4}
                  fontSize={isGate ? 12.5 : 10.5}
                  fontWeight={isGate ? 700 : 600}
                  fill={isGate ? "#6ee7b7" : "#cbd5e1"}
                >
                  {loc.name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="map-legend">
        <span>
          <span className="legend-dot" style={{ background: "#10b981" }} />
          Campus Main Gate
        </span>
        <span>
          <span className="legend-dot" style={{ background: "#38bdf8" }} />
          Solid line: Carpool route
        </span>
        <span>
          <span className="legend-dot" style={{ background: "#a78bfa" }} />
          Dashed line: Shared Cab Pool
        </span>
        <span>
          <span className="legend-dot" style={{ background: "#f59e0b" }} />
          Unmatched trip ({unmatchedTrips.length})
        </span>
      </div>
    </section>
  );
}
