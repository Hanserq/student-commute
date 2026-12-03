"use client";

import { useEffect, useState } from "react";
import type { Location, TripCreate, TripDirection, TripRole } from "@/lib/types";

interface TripFormProps {
  locations: Record<string, Location>;
  defaultName: string;
  submitting: boolean;
  onSubmit: (payload: TripCreate, autoMatch: boolean) => Promise<void>;
}

const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

function RoleIllustration({ role }: { role: TripRole }) {
  if (role === "driver") {
    return (
      <svg width="42" height="24" viewBox="0 0 42 24" aria-hidden="true">
        <rect x="3" y="10" width="36" height="9" rx="3" fill="currentColor" />
        <path d="M9 10 L14 3 L28 3 L33 10 Z" fill="currentColor" />
        <circle cx="11" cy="20" r="3.2" fill="#fffdf9" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="31" cy="20" r="3.2" fill="#fffdf9" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  if (role === "cab_pool") {
    return (
      <svg width="42" height="24" viewBox="0 0 42 24" aria-hidden="true">
        <rect x="16" y="1" width="10" height="3.5" rx="1" fill="#d95d39" />
        <rect x="3" y="10" width="36" height="9" rx="3" fill="currentColor" />
        <path d="M10 10 L15 4 L27 4 L32 10 Z" fill="currentColor" />
        <circle cx="11" cy="20" r="3.2" fill="#fffdf9" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="31" cy="20" r="3.2" fill="#fffdf9" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg width="42" height="24" viewBox="0 0 42 24" aria-hidden="true">
      <circle cx="11" cy="18" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="31" cy="18" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M11 18 L19 10 L27 10 L31 18 M19 10 L17 6 M27 10 L29 6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function TripForm({
  locations,
  defaultName,
  submitting,
  onSubmit,
}: TripFormProps) {
  const hubKeys = Object.keys(locations).filter((k) => k !== "campus_gate");

  const [studentName, setStudentName] = useState(defaultName || "");
  const [role, setRole] = useState<TripRole>("rider");
  const [direction, setDirection] = useState<TripDirection>("to_campus");
  const [hubKey, setHubKey] = useState<string>("midtown_cross");
  const [earliest, setEarliest] = useState("08:20");
  const [latest, setLatest] = useState("08:50");
  const [seats, setSeats] = useState(1);
  const [maxDetour, setMaxDetour] = useState(2.5);
  const [days, setDays] = useState<string[]>(["Mon", "Wed", "Fri"]);

  useEffect(() => {
    if (defaultName && !studentName) {
      setStudentName(defaultName);
    }
  }, [defaultName, studentName]);

  const toggleDay = (day: string) => {
    setDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hub = locations[hubKey] ?? Object.values(locations)[0];
    const gate = locations.campus_gate ?? Object.values(locations)[0];
    if (!hub || !gate) return;

    const origin = direction === "to_campus" ? hub : gate;
    const destination = direction === "to_campus" ? gate : hub;

    await onSubmit(
      {
        student_name: studentName.trim() || "Campus Student",
        role,
        direction,
        origin,
        destination,
        earliest_departure: earliest,
        latest_departure: latest,
        seats_available: role === "driver" ? seats : 0,
        seats_needed: role === "driver" ? 0 : seats,
        max_detour_km: maxDetour,
        days,
      },
      true
    );
    setStudentName("");
  };

  return (
    <section className="editorial-panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading">Register a Commute</h2>
          <p className="panel-caption">
            Choose ride mode, pickup hub, departure window, and detour budget
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="form-grid">
        <div className="field full">
          <label>Commute Mode</label>
          <div className="vehicle-picker">
            {(
              [
                ["rider", "Need a Seat"],
                ["driver", "Drive Car"],
                ["cab_pool", "Split Cab"],
              ] as const
            ).map(([val, text]) => (
              <button
                key={val}
                type="button"
                className={`vehicle-option ${role === val ? "active" : ""}`}
                onClick={() => {
                  setRole(val);
                  setSeats(val === "driver" ? 3 : 1);
                }}
              >
                <RoleIllustration role={val} />
                <span>{text}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="student-name">Student Name</label>
          <input
            id="student-name"
            className="input"
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
            placeholder="e.g. Priya Sharma"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="trip-direction">Direction</label>
          <select
            id="trip-direction"
            className="select"
            value={direction}
            onChange={(e) => setDirection(e.target.value as TripDirection)}
          >
            <option value="to_campus">To Campus Main Gate</option>
            <option value="from_campus">From Campus Main Gate</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="trip-hub">
            {direction === "to_campus" ? "Pickup Hub" : "Dropoff Hub"}
          </label>
          <select
            id="trip-hub"
            className="select"
            value={hubKey}
            onChange={(e) => setHubKey(e.target.value)}
          >
            {hubKeys.map((k) => (
              <option key={k} value={k}>
                {locations[k].name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="seats">
            {role === "driver" ? "Seats Available" : "Seats Needed"}
          </label>
          <input
            id="seats"
            type="number"
            min={1}
            max={role === "driver" ? 6 : 4}
            className="input"
            value={seats}
            onChange={(e) => setSeats(Number(e.target.value))}
          />
        </div>

        <div className="field">
          <label htmlFor="earliest">Earliest Departure</label>
          <input
            id="earliest"
            type="time"
            className="input"
            value={earliest}
            onChange={(e) => setEarliest(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="latest">Latest Departure</label>
          <input
            id="latest"
            type="time"
            className="input"
            value={latest}
            onChange={(e) => setLatest(e.target.value)}
            required
          />
        </div>

        <div className="field full">
          <label htmlFor="detour">Max Acceptable Detour — {maxDetour.toFixed(1)} km</label>
          <input
            id="detour"
            type="range"
            min={0.5}
            max={5.0}
            step={0.5}
            value={maxDetour}
            onChange={(e) => setMaxDetour(Number(e.target.value))}
          />
        </div>

        <div className="field full">
          <label>Recurring Schedule</label>
          <div className="days-row">
            {ALL_DAYS.map((day) => (
              <button
                type="button"
                key={day}
                className={`day-chip ${days.includes(day) ? "on" : ""}`}
                onClick={() => toggleDay(day)}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        <div className="field full">
          <button type="submit" className="btn btn-forest" disabled={submitting}>
            {submitting ? "Registering & Matching..." : "Register Trip & Auto-Match"}
          </button>
        </div>
      </form>
    </section>
  );
}
