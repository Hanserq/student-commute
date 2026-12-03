"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { CommuteMap } from "@/components/CommuteMap";
import { GroupsPanel } from "@/components/GroupsPanel";
import { RebalanceFeed } from "@/components/RebalanceFeed";
import { RoadDiorama } from "@/components/RoadDiorama";
import { SavingsStrip } from "@/components/SavingsStrip";
import { TripForm } from "@/components/TripForm";
import {
  getCurrentIdToken,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
} from "@/lib/firebase-client";
import type { Location, ScenarioSnapshot, TripCreate } from "@/lib/types";
import { LogIn, LogOut, RotateCcw, Sparkles, Zap } from "lucide-react";

function BrandMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <rect x="2" y="11" width="22" height="8" rx="3" fill="currentColor" />
      <path d="M6 11 L9.5 5.5 L16.5 5.5 L20 11 Z" fill="currentColor" />
      <circle cx="7.5" cy="20" r="2.6" fill="#1b4d3e" stroke="#fffdf9" strokeWidth="1.4" />
      <circle cx="18.5" cy="20" r="2.6" fill="#1b4d3e" stroke="#fffdf9" strokeWidth="1.4" />
    </svg>
  );
}

export default function HomePage() {
  const [snapshot, setSnapshot] = useState<ScenarioSnapshot | null>(null);
  const [locations, setLocations] = useState<Record<string, Location>>({});
  const [user, setUser] = useState<User | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [busyTripId, setBusyTripId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await getCurrentIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [locRes, stateRes] = await Promise.all([
        fetch("/api/locations"),
        fetch("/api/state"),
      ]);
      const locData = (await locRes.json()) as Record<string, Location>;
      let stateData = (await stateRes.json()) as ScenarioSnapshot;

      if (stateData.trips.length === 0 && stateData.rebalance_log.length === 0) {
        const seedRes = await fetch("/api/demo/seed?auto_match=true", { method: "POST" });
        stateData = (await seedRes.json()) as ScenarioSnapshot;
      }
      setLocations(locData);
      setSnapshot(stateData);
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Failed to load commute data",
        error: true,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeAuth((u) => setUser(u));
    void loadInitial();
    return () => unsub();
  }, [loadInitial]);

  const handleSeed = async () => {
    setActionBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/demo/seed?auto_match=true", {
        method: "POST",
        headers,
      });
      const data = (await res.json()) as ScenarioSnapshot;
      setSnapshot(data);
      setSelectedGroupId(null);
      setToast({
        msg: `Seeded ${data.trips.length} morning commutes and paired ${data.savings.matched_students} students into ${data.groups.length} shared vehicles.`,
      });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : "Seed failed", error: true });
    } finally {
      setActionBusy(false);
    }
  };

  const handleMatch = async () => {
    setActionBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/match", { method: "POST", headers });
      const data = (await res.json()) as ScenarioSnapshot;
      setSnapshot(data);
      setToast({
        msg: `Matched ${data.savings.matched_students} students into ${data.groups.length} groups (-${data.savings.gate_congestion_reduction_pct}% gate traffic).`,
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleReset = async () => {
    setActionBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/demo/reset", { method: "POST", headers });
      const data = (await res.json()) as ScenarioSnapshot;
      setSnapshot(data);
      setSelectedGroupId(null);
      setToast({ msg: "Cleared all trips, boarding passes, and dispatch events." });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRegisterTrip = async (payload: TripCreate, autoMatch: boolean) => {
    setActionBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/trips?auto_match=${autoMatch ? "true" : "false"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.detail || "Could not register trip");
      }
      setSnapshot(body.snapshot as ScenarioSnapshot);
      const created = body.trip;
      setToast({
        msg:
          created.status === "matched"
            ? `${created.student_name} registered and paired into ${created.group_id}.`
            : `${created.student_name} registered (${created.unmatched_reason ?? "pending match"}).`,
      });
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Trip registration failed",
        error: true,
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelTrip = async (tripId: string) => {
    setBusyTripId(tripId);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/trips/${tripId}/cancel`, {
        method: "POST",
        headers,
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.detail || "Cancellation failed");
      }
      setSnapshot(body.snapshot as ScenarioSnapshot);
      if (
        selectedGroupId &&
        !body.snapshot.groups.some((g: { group_id: string }) => g.group_id === selectedGroupId)
      ) {
        setSelectedGroupId(null);
      }
      setToast({ msg: body.event.summary });
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Cancellation failed",
        error: true,
      });
    } finally {
      setBusyTripId(null);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      const signedInUser = await signInWithGoogle();
      setToast({ msg: `Signed in as ${signedInUser.displayName ?? signedInUser.email}` });
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Google Sign-In failed",
        error: true,
      });
    }
  };

  return (
    <main className="app-shell">
      <header className="masthead">
        <div className="masthead-left">
          <div className="masthead-emblem">
            <BrandMark />
          </div>
          <div>
            <div className="masthead-kicker">Campus Mobility Dispatch</div>
            <h1 className="masthead-title">Student Commute Matcher</h1>
            <p className="masthead-sub">
              Coordinated carpools, strict detour & seat bounds, live cancellation rescue
            </p>
          </div>
        </div>

        <div className="masthead-actions">
          <span className={`storage-badge ${snapshot?.storage === "firestore" ? "" : "memory"}`}>
            <span className="status-dot" />
            {snapshot?.storage === "firestore" ? "FIRESTORE LIVE" : "IN-MEMORY DEMO"}
          </span>

          <button className="btn btn-forest" disabled={actionBusy} onClick={handleSeed}>
            <Sparkles size={15} /> Load 36 Rush Commutes
          </button>

          <button className="btn btn-terracotta" disabled={actionBusy} onClick={handleMatch}>
            <Zap size={15} /> Match Routes
          </button>

          <button className="btn" disabled={actionBusy} onClick={handleReset}>
            <RotateCcw size={15} /> Reset
          </button>

          {user ? (
            <div className="user-pill">
              {user.photoURL && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.photoURL} alt={user.displayName ?? "Student"} className="user-avatar" />
              )}
              <span>{user.displayName ?? user.email}</span>
              <button className="btn btn-sm" onClick={() => void signOutUser()} title="Sign out">
                <LogOut size={13} />
              </button>
            </div>
          ) : (
            <button className="btn" onClick={() => void handleGoogleSignIn()}>
              <LogIn size={15} /> Google Sign-In
            </button>
          )}
        </div>
      </header>

      {toast && (
        <div className={`dispatch-toast ${toast.error ? "error" : ""}`}>
          <span>{toast.msg}</span>
          <button className="btn btn-sm" onClick={() => setToast(null)}>
            Dismiss
          </button>
        </div>
      )}

      {loading || !snapshot ? (
        <div className="empty-box">Loading campus transit network...</div>
      ) : (
        <>
          <RoadDiorama savings={snapshot.savings} />
          <SavingsStrip savings={snapshot.savings} />

          <div className="workspace-grid">
            <div className="stack-col">
              <CommuteMap
                locations={locations}
                groups={snapshot.groups}
                unmatchedTrips={snapshot.unmatched_trips}
                selectedGroupId={selectedGroupId}
                onSelectGroup={setSelectedGroupId}
              />
              <TripForm
                locations={locations}
                defaultName={user?.displayName ?? ""}
                submitting={actionBusy}
                onSubmit={handleRegisterTrip}
              />
            </div>

            <div className="stack-col">
              <GroupsPanel
                groups={snapshot.groups}
                selectedGroupId={selectedGroupId}
                busyTripId={busyTripId}
                onSelectGroup={setSelectedGroupId}
                onCancelTrip={(tid) => void handleCancelTrip(tid)}
              />
              <RebalanceFeed
                events={snapshot.rebalance_log}
                unmatchedTrips={snapshot.unmatched_trips}
              />
            </div>
          </div>
        </>
      )}
    </main>
  );
}
