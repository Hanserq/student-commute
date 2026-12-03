"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { CommuteMap } from "@/components/CommuteMap";
import { GroupsPanel } from "@/components/GroupsPanel";
import { RebalanceFeed } from "@/components/RebalanceFeed";
import { SavingsStrip } from "@/components/SavingsStrip";
import { TripForm } from "@/components/TripForm";
import {
  getCurrentIdToken,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
} from "@/lib/firebase-client";
import type { Location, ScenarioSnapshot, TripCreate } from "@/lib/types";
import { Car, Database, LogIn, LogOut, RotateCcw, Sparkles, Zap } from "lucide-react";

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

      // Auto-seed the 36-student rush demo on first visit if completely empty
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
        msg: `Seeded ${data.trips.length} student commutes and matched ${data.savings.matched_students} students into ${data.groups.length} shared vehicles.`,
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
      setToast({ msg: "Cleared all trips, groups, and rebalance events." });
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
            ? `${created.student_name} registered and matched into ${created.group_id}!`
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
      if (selectedGroupId && !body.snapshot.groups.some((g: { group_id: string }) => g.group_id === selectedGroupId)) {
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
      <header className="topbar">
        <div className="brand-wrap">
          <div className="brand-icon">
            <Car size={22} />
          </div>
          <div>
            <div className="brand-title">Student Commute Matcher</div>
            <div className="brand-sub">
              Route matching, seat & detour enforcement, cancellation rebalancing, and gate impact
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          <span className={`status-pill ${snapshot?.storage === "firestore" ? "" : "memory"}`}>
            <Database size={13} />
            {snapshot?.storage === "firestore" ? "Firestore Live" : "In-Memory Mode"}
          </span>

          <button className="btn btn-emerald" disabled={actionBusy} onClick={handleSeed}>
            <Sparkles size={15} /> Load 36 Rush Commutes
          </button>

          <button className="btn btn-primary" disabled={actionBusy} onClick={handleMatch}>
            <Zap size={15} /> Match Routes
          </button>

          <button className="btn" disabled={actionBusy} onClick={handleReset}>
            <RotateCcw size={15} /> Reset
          </button>

          {user ? (
            <div className="user-chip">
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
              <LogIn size={15} /> Sign in with Google
            </button>
          )}
        </div>
      </header>

      {toast && (
        <div className={`toast ${toast.error ? "error" : ""}`}>
          <span>{toast.msg}</span>
          <button className="btn btn-sm" onClick={() => setToast(null)}>
            Dismiss
          </button>
        </div>
      )}

      {loading || !snapshot ? (
        <div className="empty-state">Loading campus commute network...</div>
      ) : (
        <>
          <SavingsStrip savings={snapshot.savings} />

          <div className="main-grid">
            <div className="column-stack">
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

            <div className="column-stack">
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
