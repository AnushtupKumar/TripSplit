import { beforeEach, describe, expect, it, vi } from 'vitest';

// Ensure Firebase is treated as unconfigured in unit tests so local repository runs
vi.mock('@/lib/firebase/config', () => ({
  isFirebaseConfigured: false,
  auth: null,
  db: null,
  ensureSignedIn: vi.fn(async () => 'test-uid-1'),
  signInWithGoogle: vi.fn(async () => null),
}));

import {
  addExpense,
  closeTrip,
  createTrip,
  insertStopBetween,
  joinTripByCode,
  reopenTrip,
  reorderStops,
  seedRajasthanDemoTrip,
  subscribeToTrip,
  toggleSettlementMark,
  updateMember,
  updateStop,
} from '../trip-repository';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('trip-repository (local fallback)', () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    const target = new EventTarget();
    vi.stubGlobal('window', {
      localStorage,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    });
  });

  it('creates a trip, joins another member on same UID with different name, and keeps same-name idempotent', async () => {
    const { tripId, memberId: alexId } = await createTrip({
      name: 'Goa Weekend',
      origin: 'Mumbai',
      destination: 'Goa',
      startDate: '2026-01-10',
      endDate: '2026-01-13',
      baseCurrency: 'INR',
      creatorName: 'Alex',
    });

    let snapshotMembers: string[] = [];
    let inviteCode = '';
    const unsub = subscribeToTrip(tripId, (bundle) => {
      inviteCode = bundle.trip?.inviteCode ?? '';
      snapshotMembers = bundle.members.map((m) => m.name);
    });
    await new Promise((r) => setTimeout(r, 10));

    expect(inviteCode.length).toBeGreaterThanOrEqual(4);
    expect(snapshotMembers).toEqual(['Alex']);

    // Same UID re-joining with same name returns Alex's memberId
    const rejoin = await joinTripByCode(inviteCode, 'Alex');
    expect(rejoin.memberId).toBe(alexId);

    // Same UID joining with a different name adds Sam
    const samJoin = await joinTripByCode(inviteCode, 'Sam');
    expect(samJoin.memberId).not.toBe(alexId);
    expect(snapshotMembers).toEqual(['Alex', 'Sam']);

    await updateMember(tripId, samJoin.memberId, { upiId: 'sam@okaxis' });
    unsub();
  });

  it('supports mid-route stop insertion, reordering, travel mode updates, and trip close/reopen', async () => {
    const { tripId, memberId } = await createTrip({
      name: 'Hill Trip',
      origin: 'Delhi',
      destination: 'Manali',
      startDate: '2026-02-01',
      endDate: '2026-02-05',
      baseCurrency: 'INR',
      creatorName: 'Riya',
    });

    let stops: { id: string; name: string; order: number; travelModeToNext: string | null }[] = [];
    let status = '';
    let settledKeys: string[] = [];

    const unsub = subscribeToTrip(tripId, (bundle) => {
      stops = bundle.stops.map((s) => ({
        id: s.id,
        name: s.name,
        order: s.order,
        travelModeToNext: s.travelModeToNext,
      }));
      status = bundle.trip?.status ?? '';
      settledKeys = bundle.trip?.settledTransactionKeys ?? [];
    });
    await new Promise((r) => setTimeout(r, 10));

    expect(stops.map((s) => s.name)).toEqual(['Delhi', 'Manali']);

    // Insert Chandigarh between Delhi and Manali
    await insertStopBetween(tripId, stops[0].order, stops[1].order, {
      name: 'Chandigarh',
      arrivalAt: null,
      departureAt: null,
      durationLabel: '2 hrs',
      notes: 'Breakfast stop',
      travelModeToNext: 'bus',
    });

    expect(stops.map((s) => s.name)).toEqual(['Delhi', 'Chandigarh', 'Manali']);

    await updateStop(tripId, stops[0].id, { travelModeToNext: 'train' });
    expect(stops[0].travelModeToNext).toBe('train');

    // Reorder stops
    await reorderStops(tripId, [stops[1].id, stops[0].id, stops[2].id]);
    expect(stops.map((s) => s.name)).toEqual(['Chandigarh', 'Delhi', 'Manali']);

    // Add expense & close/reopen trip
    await addExpense(tripId, {
      title: 'Bus Tickets',
      amountMinor: 150000,
      currency: 'INR',
      exchangeRateToBase: 1,
      baseAmountMinor: 150000,
      category: 'transport',
      date: '2026-02-01T10:00:00.000Z',
      paidByMemberId: memberId,
      splitType: 'equal',
      splits: { [memberId]: 150000 },
      isFixedAdvance: false,
    });

    await closeTrip(tripId);
    expect(status).toBe('closed');
    await toggleSettlementMark(tripId, 'a->b', true);
    expect(settledKeys).toContain('a->b');
    await reopenTrip(tripId);
    expect(status).toBe('active');

    unsub();
  });

  it('seeds and resets the Rajasthan Demo Trip', async () => {
    const demoId = await seedRajasthanDemoTrip(true);
    let memberCount = 0;
    const unsub = subscribeToTrip(demoId, (b) => {
      memberCount = b.members.length;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(memberCount).toBe(4);
    unsub();
  });
});
