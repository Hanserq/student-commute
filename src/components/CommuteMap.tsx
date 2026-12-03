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
  "#1b4d3e",
  "#d95d39",
  "#1d4ed8",
  "#0f766e",
  "#b45309",
  "#7c3aed",
  "#0369a1",
  "#be123c",
];

const SVG_W = 720;
const SVG_H = 420;
const PAD_X = 72;
const PAD_Y = 46;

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

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    const midY = ((prev.y + curr.y) / 2).toFixed(1);
    d += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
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
    <section className="editorial-panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading">Campus Transit Atlas</h2>
          <p className="panel-caption">
            Click any transit line or boarding pass to trace live pickups toward Campus Main Gate
          </p>
        </div>
        {selectedGroup && (
          <button className="btn btn-sm" onClick={() => onSelectGroup(null)}>
            View All Lines
          </button>
        )}
      </div>

      <div className="carto-frame">
        <svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} className="carto-svg" role="img" aria-label="Editorial campus transit map">
          {/* Warm cartographic terrain: campus greenbelt & river ribbon */}
          <path
            d="M -20 120 Q 190 95 360 185 T 740 230"
            fill="none"
            stroke="#d7e4e8"
            strokeWidth="26"
            strokeLinecap="round"
            opacity="0.7"
          />
          <ellipse cx="215" cy="318" rx="95" ry="52" fill="#dce7db" opacity="0.85" />
          <ellipse cx="520" cy="115" rx="85" ry="44" fill="#e1eadf" opacity="0.7" />

          {/* Fine editorial map grid */}
          {[0.2, 0.4, 0.6, 0.8].map((t) => (
            <g key={t} opacity={0.35}>
              <line x1={0} y1={SVG_H * t} x2={SVG_W} y2={SVG_H * t} stroke="#d5cebe" strokeWidth="1" />
              <line x1={SVG_W * t} y1={0} x2={SVG_W * t} y2={SVG_H} stroke="#d5cebe" strokeWidth="1" />
            </g>
          ))}

          {/* Group transit paths + animated gliding vehicles */}
          {groups.map((grp, idx) => {
            const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
            const isSelected = selectedGroupId === grp.group_id;
            const dimmed = selectedGroupId !== null && !isSelected;
            const pts = grp.route_stops.map((s) => project(s.lat, s.lng));
            const d = buildSmoothPath(pts);
            const pathId = `route-path-${grp.group_id}`;
            const dur = `${6 + (idx % 4) * 1.4}s`;

            return (
              <g
                key={grp.group_id}
                style={{ cursor: "pointer" }}
                onClick={() => onSelectGroup(isSelected ? null : grp.group_id)}
              >
                <path
                  id={pathId}
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={isSelected ? 4.5 : 2.6}
                  strokeDasharray={grp.mode === "cab_pool" ? "7 5" : isSelected ? "10 6" : undefined}
                  className={isSelected || grp.mode === "cab_pool" ? "route-flow" : undefined}
                  opacity={dimmed ? 0.16 : isSelected ? 1 : 0.78}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Animated vehicle dot gliding along active/selected routes */}
                {!dimmed && pts.length >= 2 && (
                  <g>
                    <circle r={isSelected ? 6 : 4.2} fill={color} stroke="#fffdf9" strokeWidth="1.6">
                      <animateMotion dur={dur} repeatCount="indefinite" path={d} />
                    </circle>
                  </g>
                )}

                {grp.route_stops.map((stop, sIdx) => {
                  const pt = project(stop.lat, stop.lng);
                  if (stop.type === "dropoff" && stop.label === "Campus Main Gate") {
                    return null;
                  }
                  return (
                    <circle
                      key={`${grp.group_id}-stop-${sIdx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5.8 : 3.8}
                      fill={color}
                      stroke="#fffdf9"
                      strokeWidth={1.6}
                      opacity={dimmed ? 0.18 : 0.95}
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
              <g key={t.id} opacity={selectedGroupId ? 0.35 : 0.95}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={5}
                  fill="#d95d39"
                  stroke="#fffdf9"
                  strokeWidth={1.6}
                >
                  <title>{`Unmatched: ${t.student_name} — ${t.unmatched_reason ?? ""}`}</title>
                </circle>
              </g>
            );
          })}

          {/* Campus hub stations */}
          {Object.entries(locations).map(([key, loc]) => {
            const pt = project(loc.lat, loc.lng);
            const isGate = key === "campus_gate";
            return (
              <g key={key}>
                {isGate && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={16}
                    fill="none"
                    stroke="#1b4d3e"
                    strokeWidth={2}
                    className="hub-pulse"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isGate ? 9.5 : 5}
                  fill={isGate ? "#1b4d3e" : "#fffdf9"}
                  stroke={isGate ? "#fffdf9" : "#161b18"}
                  strokeWidth={isGate ? 2.5 : 1.8}
                />
                <text
                  x={isGate ? pt.x - 122 : pt.x + 9}
                  y={isGate ? pt.y - 12 : pt.y + 4}
                  fontSize={isGate ? 12 : 10.5}
                  fontWeight={700}
                  fill={isGate ? "#1b4d3e" : "#27302a"}
                >
                  {loc.name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="carto-legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: "#1b4d3e" }} />
          Campus Main Gate (Destination)
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: "#1d4ed8" }} />
          Solid line: Carpool vehicle
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: "#7c3aed" }} />
          Dashed line: Shared Cab Pool
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: "#d95d39" }} />
          Unmatched outlier ({unmatchedTrips.length})
        </span>
      </div>
    </section>
  );
}
