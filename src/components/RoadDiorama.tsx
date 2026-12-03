"use client";

import { useState } from "react";
import type { SavingsSummary } from "@/lib/types";

interface RoadDioramaProps {
  savings: SavingsSummary;
}

function SedanSvg({ color, roofTag }: { color: string; roofTag?: string }) {
  return (
    <g>
      <rect x="2" y="14" width="58" height="15" rx="5" fill={color} />
      <path d="M12 15 L20 4 L42 4 L50 15 Z" fill={color} />
      <path d="M21 6 L30 6 L30 14 L15 14 Z" fill="#e6f0ec" opacity="0.92" />
      <path d="M32 6 L40 6 L46 14 L32 14 Z" fill="#e6f0ec" opacity="0.92" />
      <circle cx="15" cy="30" r="5.2" fill="#161b18" />
      <circle cx="15" cy="30" r="2.2" fill="#cbd5e1" />
      <circle cx="46" cy="30" r="5.2" fill="#161b18" />
      <circle cx="46" cy="30" r="2.2" fill="#cbd5e1" />
      <rect x="57" y="18" width="4" height="4" rx="1" fill="#fde047" />
      {roofTag && (
        <g>
          <rect x="22" y="-1" width="18" height="6" rx="2" fill="#161b18" />
          <text x="31" y="3.8" textAnchor="middle" fontSize="4.6" fill="#fffdf9" fontWeight="700">
            {roofTag}
          </text>
        </g>
      )}
    </g>
  );
}

function ScooterBikeSvg({ helmetColor }: { helmetColor: string }) {
  return (
    <g>
      {/* Wheels */}
      <circle cx="10" cy="28" r="5.5" fill="none" stroke="#161b18" strokeWidth="2.4" />
      <circle cx="34" cy="28" r="5.5" fill="none" stroke="#161b18" strokeWidth="2.4" />
      {/* Frame */}
      <path d="M10 28 L19 17 L29 17 L34 28 M19 17 L16 11 M29 17 L31 11" stroke="#d95d39" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* Rider */}
      <circle cx="22" cy="7" r="4.2" fill={helmetColor} />
      <path d="M20 11 L18 19 L25 21" stroke="#161b18" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </g>
  );
}

export function RoadDiorama({ savings }: RoadDioramaProps) {
  const [view, setView] = useState<"matched" | "solo">("matched");

  return (
    <section className="diorama-card">
      <div className="diorama-head">
        <div>
          <div className="diorama-title">
            {view === "matched"
              ? `Live Campus Gate Flow — ${savings.vehicles_after} Shared Vehicles (-${savings.gate_congestion_reduction_pct}% Congestion)`
              : `Unmatched Morning Rush — ${savings.vehicles_before} Solo Vehicles Queued`}
          </div>
          <div className="diorama-sub">
            Toggle to compare solo rush-hour gridlock vs. coordinated carpools, cabs & campus bikes
          </div>
        </div>

        <div className="seg-tabs" role="tablist" aria-label="Traffic comparison mode">
          <button
            className={`seg-btn ${view === "matched" ? "active" : ""}`}
            onClick={() => setView("matched")}
          >
            Shared Flow ({savings.vehicles_after})
          </button>
          <button
            className={`seg-btn ${view === "solo" ? "active" : ""}`}
            onClick={() => setView("solo")}
          >
            Solo Rush ({savings.vehicles_before})
          </button>
        </div>
      </div>

      <div className="diorama-stage">
        <svg viewBox="0 0 820 158" className="diorama-svg" aria-label="Animated campus gate road diorama">
          {/* Background hills & campus buildings */}
          <path d="M0 92 Q150 58 320 92 T640 88 T820 92 L820 92 L0 92 Z" fill="#d9e3db" />
          <rect x="44" y="42" width="48" height="50" rx="3" fill="#cfc6b4" />
          <rect x="52" y="52" width="10" height="12" fill="#f5f1e8" />
          <rect x="70" y="52" width="10" height="12" fill="#f5f1e8" />
          <rect x="108" y="56" width="38" height="36" rx="3" fill="#dcd3c1" />

          {/* Trees */}
          {[185, 290, 440, 560].map((tx) => (
            <g key={tx}>
              <rect x={tx - 2} y="74" width="4" height="18" fill="#6b4f3a" />
              <circle cx={tx} cy="66" r="13" fill="#2d6a4f" opacity="0.9" />
            </g>
          ))}

          {/* Campus Main Gate Archway on the right */}
          <g transform="translate(690, 26)">
            <rect x="0" y="14" width="14" height="54" rx="2" fill="#1b4d3e" />
            <rect x="86" y="14" width="14" height="54" rx="2" fill="#1b4d3e" />
            <rect x="-6" y="6" width="112" height="16" rx="4" fill="#161b18" />
            <text x="50" y="17" textAnchor="middle" fontSize="8.5" fill="#fffdf9" fontWeight="700" letterSpacing="0.8">
              CAMPUS GATE
            </text>
          </g>

          {/* Road surface & lane divider */}
          <rect x="0" y="92" width="820" height="66" fill="#2a302d" />
          <rect x="0" y="92" width="820" height="3" fill="#c7bfb0" />
          <line
            x1="0"
            y1="125"
            x2="820"
            y2="125"
            stroke="#e8dfc8"
            strokeWidth="2"
            strokeDasharray="18 14"
            opacity="0.7"
          />

          {/* Animated Vehicles */}
          {view === "matched" ? (
            <>
              <g className="anim-car-fast">
                <g transform="translate(0, 96)">
                  <SedanSvg color="#1b4d3e" roofTag="3/4" />
                </g>
              </g>
              <g className="anim-cab">
                <g transform="translate(0, 96)">
                  <SedanSvg color="#d95d39" roofTag="CAB" />
                </g>
              </g>
              <g className="anim-bike">
                <g transform="translate(0, 121)">
                  <ScooterBikeSvg helmetColor="#1d4ed8" />
                </g>
              </g>
              <g className="anim-car-mid">
                <g transform="translate(0, 122)">
                  <SedanSvg color="#2563eb" roofTag="4/4" />
                </g>
              </g>
            </>
          ) : (
            <>
              <g className="anim-car-fast">
                <g transform="translate(0, 96)">
                  <SedanSvg color="#64748b" roofTag="1/4" />
                </g>
              </g>
              <g className="anim-car-late">
                <g transform="translate(0, 96)">
                  <SedanSvg color="#d95d39" roofTag="1/4" />
                </g>
              </g>
              <g className="anim-cab">
                <g transform="translate(0, 96)">
                  <SedanSvg color="#475569" roofTag="SOLO" />
                </g>
              </g>
              <g className="anim-car-mid">
                <g transform="translate(0, 122)">
                  <SedanSvg color="#334155" roofTag="1/4" />
                </g>
              </g>
              <g className="anim-bike">
                <g transform="translate(0, 121)">
                  <ScooterBikeSvg helmetColor="#b45309" />
                </g>
              </g>
              <g className="anim-bike-2">
                <g transform="translate(0, 121)">
                  <ScooterBikeSvg helmetColor="#1b4d3e" />
                </g>
              </g>
            </>
          )}
        </svg>
      </div>
    </section>
  );
}
