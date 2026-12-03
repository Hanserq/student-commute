import type { Firestore } from "firebase-admin/firestore";
import { getFirestoreDb } from "./firebase-admin.ts";
import { matchTrips } from "./matcher.ts";
import { cancelAndRebalance } from "./rebalancer.ts";
import { computeSoloCost, roadDistanceKm } from "./routing.ts";
import { computeSavings } from "./savings.ts";
import { generateSyntheticTrips } from "./synthetic.ts";
import {
  validateTripCreate,
  type AuthenticatedUser,
  type MatchGroup,
  type RebalanceEvent,
  type ScenarioSnapshot,
  type Trip,
  type TripCreate,
  type TripStatus,
} from "./types.ts";

interface StoreState {
  trips: Trip[];
  groups: MatchGroup[];
  rebalanceLog: RebalanceEvent[];
  nextTripNum: number;
  nextGroupNum: number;
  nextEventNum: number;
}

const globalForStore = globalThis as unknown as {
  __commuteMemoryState?: StoreState;
};

function createEmptyState(): StoreState {
  return {
    trips: [],
    groups: [],
    rebalanceLog: [],
    nextTripNum: 1,
    nextGroupNum: 1,
    nextEventNum: 1,
  };
}

function getMemoryState(): StoreState {
  if (!globalForStore.__commuteMemoryState) {
    globalForStore.__commuteMemoryState = createEmptyState();
  }
  return globalForStore.__commuteMemoryState;
}

const COLS = {
  trips: "commute_trips",
  groups: "commute_groups",
  events: "commute_rebalance_log",
  meta: "commute_meta",
  metaDoc: "state",
} as const;

async function loadState(db: Firestore | null): Promise<StoreState> {
  if (!db) {
    return structuredClone(getMemoryState());
  }

  const [metaSnap, tripsSnap, groupsSnap, eventsSnap] = await Promise.all([
    db.collection(COLS.meta).doc(COLS.metaDoc).get(),
    db.collection(COLS.trips).get(),
    db.collection(COLS.groups).get(),
    db.collection(COLS.events).get(),
  ]);

  const meta = metaSnap.exists ? (metaSnap.data() ?? {}) : {};
  const trips = tripsSnap.docs
    .map((d) => d.data() as Trip)
    .sort((a, b) => a.id.localeCompare(b.id));
  const groups = groupsSnap.docs
    .map((d) => d.data() as MatchGroup)
    .sort((a, b) => a.group_id.localeCompare(b.group_id));
  const rebalanceLog = eventsSnap.docs
    .map((d) => d.data() as RebalanceEvent)
    .sort((a, b) => b.event_id.localeCompare(a.event_id));

  return {
    trips,
    groups,
    rebalanceLog,
    nextTripNum: Number(meta.nextTripNum ?? 1),
    nextGroupNum: Number(meta.nextGroupNum ?? 1),
    nextEventNum: Number(meta.nextEventNum ?? 1),
  };
}

async function syncCollection(
  db: Firestore,
  batch: FirebaseFirestore.WriteBatch,
  colName: string,
  desired: Map<string, object>
): Promise<void> {
  const colRef = db.collection(colName);
  const existing = await colRef.get();
  for (const doc of existing.docs) {
    if (!desired.has(doc.id)) {
      batch.delete(colRef.doc(doc.id));
    }
  }
  for (const [id, data] of desired.entries()) {
    batch.set(colRef.doc(id), data);
  }
}

async function saveState(db: Firestore | null, state: StoreState): Promise<void> {
  if (!db) {
    globalForStore.__commuteMemoryState = structuredClone(state);
    return;
  }

  const batch = db.batch();
  batch.set(db.collection(COLS.meta).doc(COLS.metaDoc), {
    nextTripNum: state.nextTripNum,
    nextGroupNum: state.nextGroupNum,
    nextEventNum: state.nextEventNum,
  });

  await Promise.all([
    syncCollection(
      db,
      batch,
      COLS.trips,
      new Map(state.trips.map((t) => [t.id, t]))
    ),
    syncCollection(
      db,
      batch,
      COLS.groups,
      new Map(state.groups.map((g) => [g.group_id, g]))
    ),
    syncCollection(
      db,
      batch,
      COLS.events,
      new Map(state.rebalanceLog.map((e) => [e.event_id, e]))
    ),
  ]);

  await batch.commit();
}

function buildSnapshot(state: StoreState, storage: "firestore" | "memory"): ScenarioSnapshot {
  const unmatched = state.trips.filter(
    (t) => t.status === "active" || t.status === "needs_rebalance"
  );
  return {
    storage,
    trips: state.trips,
    groups: state.groups,
    unmatched_trips: unmatched,
    rebalance_log: state.rebalanceLog,
    savings: computeSavings(state.trips, state.groups),
  };
}

function buildTrip(
  state: StoreState,
  input: TripCreate,
  user: AuthenticatedUser | null = null
): Trip {
  const valid = validateTripCreate(input);
  const soloKm = roadDistanceKm(valid.origin, valid.destination);
  const soloCost = computeSoloCost(soloKm, valid.role);
  const id = `trip-${String(state.nextTripNum).padStart(2, "0")}`;
  state.nextTripNum += 1;

  return {
    ...valid,
    id,
    status: "active",
    group_id: null,
    solo_distance_km: soloKm,
    solo_cost: soloCost,
    unmatched_reason: null,
    user_uid: user?.uid ?? null,
    user_email: user?.email ?? null,
  };
}

export class CommuteService {
  private customDb: Firestore | null | undefined;

  constructor(customDb?: Firestore | null) {
    this.customDb = customDb;
  }

  private resolveDb(): Firestore | null {
    if (this.customDb !== undefined) return this.customDb;
    return getFirestoreDb();
  }

  private storageMode(db: Firestore | null): "firestore" | "memory" {
    return db ? "firestore" : "memory";
  }

  async getSnapshot(): Promise<ScenarioSnapshot> {
    const db = this.resolveDb();
    const state = await loadState(db);
    return buildSnapshot(state, this.storageMode(db));
  }

  async reset(): Promise<ScenarioSnapshot> {
    const db = this.resolveDb();
    const state = createEmptyState();
    await saveState(db, state);
    return buildSnapshot(state, this.storageMode(db));
  }

  async seedDemo(autoMatch = true, seed = 42): Promise<ScenarioSnapshot> {
    const db = this.resolveDb();
    const state = createEmptyState();
    for (const spec of generateSyntheticTrips(seed)) {
      state.trips.push(buildTrip(state, spec));
    }
    if (autoMatch) {
      const res = matchTrips(state.trips, null, false, 1);
      state.groups = res.groups;
      state.nextGroupNum = res.nextGroupNum;
    }
    await saveState(db, state);
    return buildSnapshot(state, this.storageMode(db));
  }

  async addTrip(
    input: TripCreate,
    autoMatch = false,
    user: AuthenticatedUser | null = null
  ): Promise<{ trip: Trip; snapshot: ScenarioSnapshot }> {
    const db = this.resolveDb();
    const state = await loadState(db);
    const trip = buildTrip(state, input, user);
    state.trips.push(trip);
    if (autoMatch) {
      const res = matchTrips(state.trips, state.groups, true, state.nextGroupNum);
      state.groups = res.groups;
      state.nextGroupNum = res.nextGroupNum;
    }
    await saveState(db, state);
    const created = state.trips.find((t) => t.id === trip.id) ?? trip;
    return {
      trip: created,
      snapshot: buildSnapshot(state, this.storageMode(db)),
    };
  }

  async runMatch(incremental = false): Promise<ScenarioSnapshot> {
    const db = this.resolveDb();
    const state = await loadState(db);
    const res = matchTrips(
      state.trips,
      incremental ? state.groups : null,
      incremental,
      incremental ? state.nextGroupNum : 1
    );
    state.groups = res.groups;
    state.nextGroupNum = res.nextGroupNum;
    await saveState(db, state);
    return buildSnapshot(state, this.storageMode(db));
  }

  async cancelTrip(
    tripId: string
  ): Promise<{ event: RebalanceEvent; snapshot: ScenarioSnapshot }> {
    const db = this.resolveDb();
    const state = await loadState(db);
    const res = cancelAndRebalance(
      tripId,
      state.trips,
      state.groups,
      state.nextGroupNum,
      state.nextEventNum
    );
    state.groups = res.groups;
    state.nextGroupNum = res.nextGroupNum;
    state.nextEventNum += 1;
    state.rebalanceLog.unshift(res.event);
    await saveState(db, state);
    return {
      event: res.event,
      snapshot: buildSnapshot(state, this.storageMode(db)),
    };
  }

  async listTrips(status?: TripStatus | null): Promise<Trip[]> {
    const snap = await this.getSnapshot();
    if (!status) return snap.trips;
    return snap.trips.filter((t) => t.status === status);
  }
}

export const commuteService = new CommuteService();
