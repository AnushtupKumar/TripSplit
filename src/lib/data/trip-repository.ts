import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  buildRajasthanDemoTrip,
  RAJASTHAN_DEMO_TRIP_ID,
} from '@/lib/demo/rajasthan-trip';
import { db, ensureSignedIn, isFirebaseConfigured } from '@/lib/firebase/config';
import { geocodeLocation } from '@/lib/geocoding/nominatim';
import type { Expense, RouteStop, Trip, TripMember } from '@/types/trip';

export interface TripBundle {
  trip: Trip | null;
  members: TripMember[];
  stops: RouteStop[];
  expenses: Expense[];
}

const AVATAR_COLORS = [
  '#2563eb',
  '#db2777',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#e11d48',
  '#4f46e5',
];

const LOCAL_STORAGE_KEY = 'tripsplit_local_store_v1';
const BROADCAST_CHANNEL_NAME = 'tripsplit_realtime_sync';
const IN_TAB_EVENT_NAME = 'tripsplit:local-store-updated';

interface LocalStoreData {
  trips: Record<string, Trip>;
  members: Record<string, Record<string, TripMember>>;
  stops: Record<string, Record<string, RouteStop>>;
  expenses: Record<string, Record<string, Expense>>;
}

function emptyLocalStore(): LocalStoreData {
  return {
    trips: {},
    members: {},
    stops: {},
    expenses: {},
  };
}

function readLocalStore(): LocalStoreData {
  if (typeof window === 'undefined') {
    return emptyLocalStore();
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return emptyLocalStore();
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      trips: parsed.trips ?? {},
      members: parsed.members ?? {},
      stops: parsed.stops ?? {},
      expenses: parsed.expenses ?? {},
    };
  } catch {
    return emptyLocalStore();
  }
}

let broadcastChannel: BroadcastChannel | null = null;
function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  }
  return broadcastChannel;
}

function writeLocalStore(store: LocalStoreData, changedTripId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
    window.dispatchEvent(
      new CustomEvent(IN_TAB_EVENT_NAME, { detail: { tripId: changedTripId } })
    );
    getBroadcastChannel()?.postMessage({ tripId: changedTripId ?? null });
  } catch {
    // Ignore storage quota errors in restricted environments.
  }
}

function getLocalTripBundle(tripId: string): TripBundle {
  const store = readLocalStore();
  const trip = store.trips[tripId] ?? null;
  const members = Object.values(store.members[tripId] ?? {}).sort((a, b) =>
    a.joinedAt.localeCompare(b.joinedAt)
  );
  const stops = Object.values(store.stops[tripId] ?? {}).sort(
    (a, b) => a.order - b.order
  );
  const expenses = Object.values(store.expenses[tripId] ?? {}).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  return { trip, members, stops, expenses };
}

function stripUndefined<T extends object>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as T;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function pickAvatarColor(indexOrSeed: number | string): string {
  if (typeof indexOrSeed === 'number') {
    return AVATAR_COLORS[Math.abs(indexOrSeed) % AVATAR_COLORS.length];
  }
  let hash = 0;
  for (let i = 0; i < indexOrSeed.length; i += 1) {
    hash = (hash * 31 + indexOrSeed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getFirestoreDb(): Firestore | null {
  return isFirebaseConfigured && db ? db : null;
}

function geocodeStopInBackground(tripId: string, stopId: string, queryText: string): void {
  if (!queryText.trim()) return;
  void geocodeLocation(queryText).then((coords) => {
    if (!coords) return;
    void updateStop(tripId, stopId, { lat: coords.lat, lng: coords.lng });
  });
}

async function touchTripUpdatedAt(firestore: Firestore, tripId: string): Promise<void> {
  try {
    await updateDoc(doc(firestore, 'trips', tripId), {
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal if trip doc was deleted concurrently.
  }
}

export function subscribeToTrip(
  tripId: string,
  onData: (bundle: TripBundle) => void,
  onError?: (err: Error) => void
): () => void {
  const firestore = getFirestoreDb();

  if (!firestore) {
    const emit = () => {
      try {
        onData(getLocalTripBundle(tripId));
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    };

    queueMicrotask(emit);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_STORAGE_KEY || event.key === null) {
        emit();
      }
    };
    const handleInTab = (event: Event) => {
      const custom = event as CustomEvent<{ tripId?: string }>;
      if (!custom.detail?.tripId || custom.detail.tripId === tripId) {
        emit();
      }
    };
    const channel = getBroadcastChannel();
    const handleBroadcast = (event: MessageEvent<{ tripId?: string | null }>) => {
      if (!event.data?.tripId || event.data.tripId === tripId) {
        emit();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorage);
      window.addEventListener(IN_TAB_EVENT_NAME, handleInTab);
    }
    channel?.addEventListener('message', handleBroadcast);

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener(IN_TAB_EVENT_NAME, handleInTab);
      }
      channel?.removeEventListener('message', handleBroadcast);
    };
  }

  let currentTrip: Trip | null = null;
  let currentMembers: TripMember[] = [];
  let currentStops: RouteStop[] = [];
  let currentExpenses: Expense[] = [];
  let tripLoaded = false;
  let membersLoaded = false;
  let stopsLoaded = false;
  let expensesLoaded = false;

  const emitIfReady = () => {
    if (tripLoaded && membersLoaded && stopsLoaded && expensesLoaded) {
      onData({
        trip: currentTrip,
        members: currentMembers,
        stops: currentStops,
        expenses: currentExpenses,
      });
    }
  };

  const handleErr = (err: unknown) => {
    onError?.(err instanceof Error ? err : new Error(String(err)));
  };

  const unsubTrip = onSnapshot(
    doc(firestore, 'trips', tripId),
    (snap) => {
      tripLoaded = true;
      currentTrip = snap.exists() ? ({ id: snap.id, ...snap.data() } as Trip) : null;
      emitIfReady();
    },
    handleErr
  );

  const unsubMembers = onSnapshot(
    collection(firestore, 'trips', tripId, 'members'),
    (snap) => {
      membersLoaded = true;
      currentMembers = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as TripMember)
        .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
      emitIfReady();
    },
    handleErr
  );

  const unsubStops = onSnapshot(
    query(collection(firestore, 'trips', tripId, 'stops'), orderBy('order', 'asc')),
    (snap) => {
      stopsLoaded = true;
      currentStops = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as RouteStop);
      emitIfReady();
    },
    handleErr
  );

  const unsubExpenses = onSnapshot(
    query(collection(firestore, 'trips', tripId, 'expenses'), orderBy('date', 'desc')),
    (snap) => {
      expensesLoaded = true;
      currentExpenses = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Expense);
      emitIfReady();
    },
    handleErr
  );

  return () => {
    unsubTrip();
    unsubMembers();
    unsubStops();
    unsubExpenses();
  };
}

export async function listRecentTrips(): Promise<Trip[]> {
  const firestore = getFirestoreDb();
  if (!firestore) {
    const store = readLocalStore();
    return Object.values(store.trips).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  }

  const q = query(
    collection(firestore, 'trips'),
    orderBy('updatedAt', 'desc'),
    limit(25)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Trip);
}

export async function findTripByInviteCode(code: string): Promise<Trip | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;

  const firestore = getFirestoreDb();
  if (!firestore) {
    const store = readLocalStore();
    const match = Object.values(store.trips).find(
      (t) => t.inviteCode.toUpperCase() === normalized
    );
    return match ?? null;
  }

  const q = query(
    collection(firestore, 'trips'),
    where('inviteCode', '==', normalized),
    limit(1)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const docSnap = snap.docs[0];
  return { id: docSnap.id, ...docSnap.data() } as Trip;
}

export async function createTrip(input: {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  creatorName: string;
}): Promise<{ tripId: string; memberId: string }> {
  const uid = await ensureSignedIn();
  const now = new Date().toISOString();
  const tripId = generateId('trip');
  const memberId = generateId('member');
  const originStopId = generateId('stop');
  const destStopId = generateId('stop');

  const trip: Trip = {
    id: tripId,
    name: input.name.trim(),
    origin: input.origin.trim(),
    destination: input.destination.trim(),
    baseCurrency: input.baseCurrency.trim().toUpperCase() || 'INR',
    startDate: input.startDate,
    endDate: input.endDate,
    inviteCode: generateInviteCode(),
    status: 'active',
    isDemo: false,
    settledTransactionKeys: [],
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };

  const creatorMember: TripMember = {
    id: memberId,
    tripId,
    userId: uid,
    name: input.creatorName.trim() || 'Trip Admin',
    role: 'admin',
    joinedAt: now,
    leftAt: null,
    isActive: true,
    avatarColor: pickAvatarColor(0),
  };

  const originStop: RouteStop = {
    id: originStopId,
    tripId,
    name: input.origin.trim() || 'Origin',
    location: input.origin.trim(),
    order: 1000,
    arrivalAt: null,
    departureAt: input.startDate ? `${input.startDate}T08:00:00.000Z` : now,
    durationLabel: 'Start',
    notes: 'Starting point',
    travelModeToNext: 'car',
  };

  const destStop: RouteStop = {
    id: destStopId,
    tripId,
    name: input.destination.trim() || 'Destination',
    location: input.destination.trim(),
    order: 2000,
    arrivalAt: input.endDate ? `${input.endDate}T18:00:00.000Z` : null,
    departureAt: null,
    durationLabel: 'Final Stop',
    notes: 'Trip destination',
    travelModeToNext: null,
  };

  const firestore = getFirestoreDb();
  if (!firestore) {
    const store = readLocalStore();
    store.trips[tripId] = trip;
    store.members[tripId] = { [memberId]: creatorMember };
    store.stops[tripId] = {
      [originStopId]: originStop,
      [destStopId]: destStop,
    };
    store.expenses[tripId] = {};
    writeLocalStore(store, tripId);
  } else {
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'trips', tripId), stripUndefined(trip));
    batch.set(
      doc(firestore, 'trips', tripId, 'members', memberId),
      stripUndefined(creatorMember)
    );
    batch.set(
      doc(firestore, 'trips', tripId, 'stops', originStopId),
      stripUndefined(originStop)
    );
    batch.set(
      doc(firestore, 'trips', tripId, 'stops', destStopId),
      stripUndefined(destStop)
    );
    await batch.commit();
  }

  geocodeStopInBackground(tripId, originStopId, originStop.name);
  geocodeStopInBackground(tripId, destStopId, destStop.name);

  return { tripId, memberId };
}

export async function joinTripByCode(
  code: string,
  memberName: string,
  joinedAt?: string
): Promise<{ tripId: string; memberId: string }> {
  const uid = await ensureSignedIn();
  const trip = await findTripByInviteCode(code);
  if (!trip) {
    throw new Error(`No trip found for invite code "${code.trim().toUpperCase()}".`);
  }

  const tripId = trip.id;
  const effectiveJoinedAt = joinedAt || new Date().toISOString();
  const trimmedName = memberName.trim() || 'Traveler';
  const normalizedName = trimmedName.toLowerCase();
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    const tripMembers = store.members[tripId] ?? {};
    const existing = Object.values(tripMembers).find(
      (m) => m.userId === uid && m.name.trim().toLowerCase() === normalizedName
    );
    if (existing) {
      return { tripId, memberId: existing.id };
    }

    const memberId = generateId('member');
    const newMember: TripMember = {
      id: memberId,
      tripId,
      userId: uid,
      name: trimmedName,
      role: 'member',
      joinedAt: effectiveJoinedAt,
      leftAt: null,
      isActive: true,
      avatarColor: pickAvatarColor(Object.keys(tripMembers).length),
    };
    store.members[tripId] = { ...tripMembers, [memberId]: newMember };
    if (store.trips[tripId]) {
      store.trips[tripId] = {
        ...store.trips[tripId],
        updatedAt: new Date().toISOString(),
      };
    }
    writeLocalStore(store, tripId);
    return { tripId, memberId };
  }

  const membersRef = collection(firestore, 'trips', tripId, 'members');
  const existingSnap = await getDocs(query(membersRef, where('userId', '==', uid)));
  const matchingDoc = existingSnap.docs.find(
    (d) => (d.data().name as string | undefined)?.trim().toLowerCase() === normalizedName
  );
  if (matchingDoc) {
    return { tripId, memberId: matchingDoc.id };
  }

  const allMembersSnap = await getDocs(membersRef);
  const memberId = generateId('member');
  const newMember: TripMember = {
    id: memberId,
    tripId,
    userId: uid,
    name: trimmedName,
    role: 'member',
    joinedAt: effectiveJoinedAt,
    leftAt: null,
    isActive: true,
    avatarColor: pickAvatarColor(allMembersSnap.size),
  };

  await runTransaction(firestore, async (tx) => {
    const tripRef = doc(firestore, 'trips', tripId);
    const tripSnap = await tx.get(tripRef);
    if (!tripSnap.exists()) {
      throw new Error('Trip no longer exists.');
    }
    tx.set(doc(firestore, 'trips', tripId, 'members', memberId), stripUndefined(newMember));
    tx.update(tripRef, { updatedAt: new Date().toISOString() });
  });

  return { tripId, memberId };
}

export async function updateMember(
  tripId: string,
  memberId: string,
  patch: Partial<TripMember>
): Promise<void> {
  const cleanPatch = stripUndefined(patch);
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    const existing = store.members[tripId]?.[memberId];
    if (!existing) return;
    store.members[tripId][memberId] = { ...existing, ...cleanPatch };
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
    return;
  }

  await updateDoc(doc(firestore, 'trips', tripId, 'members', memberId), cleanPatch);
  await touchTripUpdatedAt(firestore, tripId);
}

export async function addStop(
  tripId: string,
  stop: Omit<RouteStop, 'id' | 'tripId'>
): Promise<string> {
  const stopId = generateId('stop');
  const fullStop: RouteStop = {
    ...stop,
    id: stopId,
    tripId,
  };

  const firestore = getFirestoreDb();
  if (!firestore) {
    const store = readLocalStore();
    store.stops[tripId] = {
      ...(store.stops[tripId] ?? {}),
      [stopId]: fullStop,
    };
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
  } else {
    await setDoc(doc(firestore, 'trips', tripId, 'stops', stopId), stripUndefined(fullStop));
    await touchTripUpdatedAt(firestore, tripId);
  }

  if (fullStop.lat === undefined || fullStop.lng === undefined) {
    geocodeStopInBackground(tripId, stopId, fullStop.location || fullStop.name);
  }

  return stopId;
}

export async function insertStopBetween(
  tripId: string,
  prevOrder: number,
  nextOrder: number | null,
  stop: Omit<RouteStop, 'id' | 'tripId' | 'order'>
): Promise<string> {
  const stopId = generateId('stop');
  const needsRenormalize =
    nextOrder !== null && Math.abs(nextOrder - prevOrder) < 0.01;
  const computedOrder =
    nextOrder === null ? prevOrder + 1000 : (prevOrder + nextOrder) / 2;

  const firestore = getFirestoreDb();
  if (!firestore) {
    const store = readLocalStore();
    const existingStops = Object.values(store.stops[tripId] ?? {}).sort(
      (a, b) => a.order - b.order
    );

    if (needsRenormalize) {
      const insertIdx = existingStops.findIndex((s) => s.order >= (nextOrder ?? Infinity));
      const newStop: RouteStop = { ...stop, id: stopId, tripId, order: 0 };
      const merged = [...existingStops];
      merged.splice(insertIdx === -1 ? merged.length : insertIdx, 0, newStop);
      const nextMap: Record<string, RouteStop> = {};
      merged.forEach((s, idx) => {
        nextMap[s.id] = { ...s, order: (idx + 1) * 1000 };
      });
      store.stops[tripId] = nextMap;
    } else {
      store.stops[tripId] = {
        ...(store.stops[tripId] ?? {}),
        [stopId]: { ...stop, id: stopId, tripId, order: computedOrder },
      };
    }
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
  } else {
    const stopsCol = collection(firestore, 'trips', tripId, 'stops');
    if (needsRenormalize) {
      const allSnap = await getDocs(query(stopsCol, orderBy('order', 'asc')));
      await runTransaction(firestore, async (tx) => {
        const existing = allSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as RouteStop);
        const insertIdx = existing.findIndex((s) => s.order >= (nextOrder ?? Infinity));
        const newStop: RouteStop = { ...stop, id: stopId, tripId, order: 0 };
        const merged = [...existing];
        merged.splice(insertIdx === -1 ? merged.length : insertIdx, 0, newStop);

        merged.forEach((s, idx) => {
          const ref = doc(firestore, 'trips', tripId, 'stops', s.id);
          if (s.id === stopId) {
            tx.set(ref, stripUndefined({ ...s, order: (idx + 1) * 1000 }));
          } else {
            tx.update(ref, { order: (idx + 1) * 1000 });
          }
        });
        tx.update(doc(firestore, 'trips', tripId), {
          updatedAt: new Date().toISOString(),
        });
      });
    } else {
      await runTransaction(firestore, async (tx) => {
        const newStop: RouteStop = {
          ...stop,
          id: stopId,
          tripId,
          order: computedOrder,
        };
        tx.set(doc(firestore, 'trips', tripId, 'stops', stopId), stripUndefined(newStop));
        tx.update(doc(firestore, 'trips', tripId), {
          updatedAt: new Date().toISOString(),
        });
      });
    }
  }

  if (stop.lat === undefined || stop.lng === undefined) {
    geocodeStopInBackground(tripId, stopId, stop.location || stop.name);
  }

  return stopId;
}

export async function reorderStops(
  tripId: string,
  orderedStopIds: string[]
): Promise<void> {
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    const stopsMap = store.stops[tripId] ?? {};
    orderedStopIds.forEach((id, idx) => {
      if (stopsMap[id]) {
        stopsMap[id] = { ...stopsMap[id], order: (idx + 1) * 1000 };
      }
    });
    store.stops[tripId] = stopsMap;
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
    return;
  }

  await runTransaction(firestore, async (tx) => {
    const tripRef = doc(firestore, 'trips', tripId);
    const tripSnap = await tx.get(tripRef);
    if (!tripSnap.exists()) return;

    orderedStopIds.forEach((id, idx) => {
      tx.update(doc(firestore, 'trips', tripId, 'stops', id), {
        order: (idx + 1) * 1000,
      });
    });
    tx.update(tripRef, { updatedAt: new Date().toISOString() });
  });
}

export async function updateStop(
  tripId: string,
  stopId: string,
  patch: Partial<RouteStop>
): Promise<void> {
  const cleanPatch = stripUndefined(patch);
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    const existing = store.stops[tripId]?.[stopId];
    if (!existing) return;
    store.stops[tripId][stopId] = { ...existing, ...cleanPatch };
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
    return;
  }

  await updateDoc(doc(firestore, 'trips', tripId, 'stops', stopId), cleanPatch);
  await touchTripUpdatedAt(firestore, tripId);
}

export async function deleteStop(tripId: string, stopId: string): Promise<void> {
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    if (store.stops[tripId]) {
      delete store.stops[tripId][stopId];
    }
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
    return;
  }

  await deleteDoc(doc(firestore, 'trips', tripId, 'stops', stopId));
  await touchTripUpdatedAt(firestore, tripId);
}

export async function addExpense(
  tripId: string,
  expense: Omit<Expense, 'id' | 'tripId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const expenseId = generateId('exp');
  const now = new Date().toISOString();
  const fullExpense: Expense = {
    ...expense,
    id: expenseId,
    tripId,
    createdAt: now,
    updatedAt: now,
  };

  const firestore = getFirestoreDb();
  if (!firestore) {
    const store = readLocalStore();
    store.expenses[tripId] = {
      ...(store.expenses[tripId] ?? {}),
      [expenseId]: fullExpense,
    };
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = now;
    }
    writeLocalStore(store, tripId);
    return expenseId;
  }

  await setDoc(
    doc(firestore, 'trips', tripId, 'expenses', expenseId),
    stripUndefined(fullExpense)
  );
  await touchTripUpdatedAt(firestore, tripId);
  return expenseId;
}

export async function updateExpense(
  tripId: string,
  expenseId: string,
  patch: Partial<Expense>
): Promise<void> {
  const cleanPatch = stripUndefined({
    ...patch,
    updatedAt: new Date().toISOString(),
  });
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    const existing = store.expenses[tripId]?.[expenseId];
    if (!existing) return;
    store.expenses[tripId][expenseId] = { ...existing, ...cleanPatch };
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = cleanPatch.updatedAt;
    }
    writeLocalStore(store, tripId);
    return;
  }

  await updateDoc(doc(firestore, 'trips', tripId, 'expenses', expenseId), cleanPatch);
  await touchTripUpdatedAt(firestore, tripId);
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<void> {
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    if (store.expenses[tripId]) {
      delete store.expenses[tripId][expenseId];
    }
    if (store.trips[tripId]) {
      store.trips[tripId].updatedAt = new Date().toISOString();
    }
    writeLocalStore(store, tripId);
    return;
  }

  await deleteDoc(doc(firestore, 'trips', tripId, 'expenses', expenseId));
  await touchTripUpdatedAt(firestore, tripId);
}

export async function closeTrip(tripId: string): Promise<void> {
  const now = new Date().toISOString();
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    if (store.trips[tripId]) {
      store.trips[tripId] = {
        ...store.trips[tripId],
        status: 'closed',
        updatedAt: now,
      };
      writeLocalStore(store, tripId);
    }
    return;
  }

  await updateDoc(doc(firestore, 'trips', tripId), {
    status: 'closed',
    updatedAt: now,
  });
}

export async function reopenTrip(tripId: string): Promise<void> {
  const now = new Date().toISOString();
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    if (store.trips[tripId]) {
      store.trips[tripId] = {
        ...store.trips[tripId],
        status: 'active',
        updatedAt: now,
      };
      writeLocalStore(store, tripId);
    }
    return;
  }

  await updateDoc(doc(firestore, 'trips', tripId), {
    status: 'active',
    updatedAt: now,
  });
}

export async function toggleSettlementMark(
  tripId: string,
  txKey: string,
  settled: boolean
): Promise<void> {
  const now = new Date().toISOString();
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    const trip = store.trips[tripId];
    if (!trip) return;
    const current = new Set(trip.settledTransactionKeys ?? []);
    if (settled) {
      current.add(txKey);
    } else {
      current.delete(txKey);
    }
    store.trips[tripId] = {
      ...trip,
      settledTransactionKeys: Array.from(current),
      updatedAt: now,
    };
    writeLocalStore(store, tripId);
    return;
  }

  await runTransaction(firestore, async (tx) => {
    const tripRef = doc(firestore, 'trips', tripId);
    const snap = await tx.get(tripRef);
    if (!snap.exists()) return;
    const data = snap.data() as Trip;
    const current = new Set(data.settledTransactionKeys ?? []);
    if (settled) {
      current.add(txKey);
    } else {
      current.delete(txKey);
    }
    tx.update(tripRef, {
      settledTransactionKeys: Array.from(current),
      updatedAt: now,
    });
  });
}

export async function seedRajasthanDemoTrip(reset = false): Promise<string> {
  const uid = await ensureSignedIn();
  const bundle = buildRajasthanDemoTrip(uid);
  const tripId = RAJASTHAN_DEMO_TRIP_ID;
  const firestore = getFirestoreDb();

  if (!firestore) {
    const store = readLocalStore();
    if (!reset && store.trips[tripId]) {
      return tripId;
    }
    store.trips[tripId] = bundle.trip;
    store.members[tripId] = Object.fromEntries(bundle.members.map((m) => [m.id, m]));
    store.stops[tripId] = Object.fromEntries(bundle.stops.map((s) => [s.id, s]));
    store.expenses[tripId] = Object.fromEntries(bundle.expenses.map((e) => [e.id, e]));
    writeLocalStore(store, tripId);
    return tripId;
  }

  const tripRef = doc(firestore, 'trips', tripId);
  if (!reset) {
    const existing = await getDoc(tripRef);
    if (existing.exists()) {
      return tripId;
    }
  } else {
    // Clean up any existing subcollection docs on reset so demo state is deterministic
    const [mSnap, sSnap, eSnap] = await Promise.all([
      getDocs(collection(firestore, 'trips', tripId, 'members')),
      getDocs(collection(firestore, 'trips', tripId, 'stops')),
      getDocs(collection(firestore, 'trips', tripId, 'expenses')),
    ]);
    const deleteBatch = writeBatch(firestore);
    mSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    sSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    eSnap.docs.forEach((d) => deleteBatch.delete(d.ref));
    await deleteBatch.commit();
  }

  const batch = writeBatch(firestore);
  batch.set(tripRef, stripUndefined(bundle.trip));
  bundle.members.forEach((m) => {
    batch.set(doc(firestore, 'trips', tripId, 'members', m.id), stripUndefined(m));
  });
  bundle.stops.forEach((s) => {
    batch.set(doc(firestore, 'trips', tripId, 'stops', s.id), stripUndefined(s));
  });
  bundle.expenses.forEach((e) => {
    batch.set(doc(firestore, 'trips', tripId, 'expenses', e.id), stripUndefined(e));
  });
  await batch.commit();

  return tripId;
}
