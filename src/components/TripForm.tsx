"use client";

import { useEffect, useState } from "react";
import type { Location, TripCreate, TripDirection, TripRole } from "@/lib/types";
import { PlusCircle } from "lucide-react";

interface TripFormProps {
  locations: Record<string, Location>;
  defaultName: string;
  submitting: boolean;
  onSubmit: (payload: TripCreate, autoMatch: boolean) => Promise<void>;
}

const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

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
    <section className="panel">
      <div className="panel-header">
        <div>
          <div className="panel-title">
            <PlusCircle size={17} color="#38bdf8" /> Register a Live Commute Trip
          </div>
          <div className="panel-sub">
            Challenge 1 — Captures route, time window, seats, and max detour
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="form-grid">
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
          <label htmlFor="trip-role">Role</label>
          <select
            id="trip-role"
            className="select"
            value={role}
            onChange={(e) => {
              const next = e.target.value as TripRole;
              setRole(next);
              setSeats(next === "driver" ? 3 : 1);
            }}
          >
            <option value="rider">Rider (Needs Seat)</option>
            <option value="driver">Driver (Has Vehicle)</option>
            <option value="cab_pool">Cab Pool (Split Auto/Cab)</option>
          </select>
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
          <label htmlFor="detour">Max Acceptable Detour ({maxDetour.toFixed(1)} km)</label>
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
          <label>Recurring Schedule (Reliability Affinity)</label>
          <div className="days-row">
            {ALL_DAYS.map((day) => (
              <button
                type="button"
                key={day}
                className={`day-pill ${days.includes(day) ? "on" : ""}`}
                onClick={() => toggleDay(day)}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        <div className="field full">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Registering & Matching..." : "Register Trip & Auto-Match"}
          </button>
        </div>
      </form>
    </section>
  );
}
