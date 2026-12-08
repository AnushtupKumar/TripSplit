import { describe, expect, it } from 'vitest';
import type { Expense, TripMember } from '@/types/trip';
import {
  SUPPORTED_CURRENCIES,
  convertToBaseMinor,
  formatMoney,
  fromMinorUnits,
  toMinorUnits,
} from '../currency';
import {
  computeEqualSplit,
  getEligibleMembersForExpense,
  validateExactSplit,
} from '../split-engine';
import {
  computeMemberBalances,
  computeMinimizedSettlements,
  computeTripAnalytics,
} from '../settlement-engine';

function makeMember(
  id: string,
  name: string,
  joinedAt: string,
  leftAt: string | null = null,
  role: 'admin' | 'member' = 'member'
): TripMember {
  return {
    id,
    tripId: 'trip-1',
    name,
    role,
    joinedAt,
    leftAt,
    isActive: leftAt === null,
    avatarColor: '#000000',
  };
}

function makeExpense(overrides: Partial<Expense> & Pick<Expense, 'id' | 'baseAmountMinor' | 'date' | 'paidByMemberId' | 'splits'>): Expense {
  return {
    tripId: 'trip-1',
    title: 'Expense',
    amountMinor: overrides.baseAmountMinor,
    currency: 'INR',
    exchangeRateToBase: 1,
    category: 'other',
    splitType: 'equal',
    isFixedAdvance: false,
    createdAt: overrides.date,
    updatedAt: overrides.date,
    ...overrides,
  };
}

describe('currency.ts', () => {
  it('supports all 10 required currencies with metadata', () => {
    const expectedCodes = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD', 'THB', 'AED'];
    for (const code of expectedCodes) {
      const info = SUPPORTED_CURRENCIES[code];
      expect(info).toBeDefined();
      expect(info.code).toBe(code);
      expect(info.symbol.length).toBeGreaterThan(0);
      expect(info.name.length).toBeGreaterThan(0);
      expect(typeof info.minorDecimals).toBe('number');
      expect(info.defaultRateToINR).toBeGreaterThan(0);
    }
    expect(SUPPORTED_CURRENCIES.JPY.minorDecimals).toBe(0);
    expect(SUPPORTED_CURRENCIES.INR.minorDecimals).toBe(2);
  });

  it('converts major <-> minor units without floating-point drift', () => {
    expect(toMinorUnits(19.99, 'USD')).toBe(1999);
    expect(toMinorUnits(9000, 'INR')).toBe(900000);
    expect(toMinorUnits(1500, 'JPY')).toBe(1500);

    expect(fromMinorUnits(1999, 'USD')).toBe(19.99);
    expect(fromMinorUnits(900000, 'INR')).toBe(9000);
    expect(fromMinorUnits(1500, 'JPY')).toBe(1500);
  });

  it('formats money with Intl.NumberFormat', () => {
    expect(formatMoney(900000, 'INR')).toContain('9,000.00');
    expect(formatMoney(900000, 'INR')).toContain('₹');
    expect(formatMoney(1250, 'USD')).toBe('$12.50');
    expect(formatMoney(1500, 'JPY')).toBe('¥1,500');
  });

  it('converts multi-currency amounts to base minor units with static fallback or custom rate', () => {
    const same = convertToBaseMinor(50000, 'INR', 'INR');
    expect(same).toEqual({ baseAmountMinor: 50000, rate: 1 });

    // 100 USD ($100.00 = 10000 cents) -> INR at custom rate 85 = 8500 INR = 850000 paise
    const custom = convertToBaseMinor(10000, 'USD', 'INR', 85);
    expect(custom).toEqual({ baseAmountMinor: 850000, rate: 85 });

    // 1000 JPY (0 decimals) -> INR (2 decimals) at defaultRateToINR (0.56) = 560 INR = 56000 paise
    const jpyToInr = convertToBaseMinor(1000, 'JPY', 'INR');
    expect(jpyToInr).toEqual({ baseAmountMinor: 56000, rate: 0.56 });

    // Fallback rate USD -> EUR
    const usdToEur = convertToBaseMinor(10000, 'USD', 'EUR');
    expect(usdToEur.rate).toBeCloseTo(84 / 91, 5);
    expect(usdToEur.baseAmountMinor).toBe(Math.round(10000 * usdToEur.rate));
  });
});

describe('split-engine.ts', () => {
  const aman = makeMember('m1', 'Aman', '2026-03-01T09:00:00.000Z', null, 'admin');
  const riya = makeMember('m2', 'Riya', '2026-03-01T09:00:00.000Z');
  const karan = makeMember('m3', 'Karan', '2026-03-01T09:00:00.000Z', '2026-03-03T18:00:00.000Z');
  const neha = makeMember('m4', 'Neha', '2026-03-04T16:30:00.000Z');
  const members = [aman, riya, karan, neha];

  it('excludes late joiner by default and includes on same-day join regardless of time-of-day', () => {
    const day2Eligible = getEligibleMembersForExpense(members, '2026-03-02');
    expect(day2Eligible.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);

    // Day 4 morning expense vs Neha joining Day 4 afternoon -> same-day join must be included
    const day4Eligible = getEligibleMembersForExpense(members, '2026-03-04T08:00:00.000Z');
    expect(day4Eligible.map((m) => m.id)).toEqual(['m1', 'm2', 'm4']);
  });

  it('includes late joiner or early leaver when specified in adminOverrideIncludedIds', () => {
    const overridden = getEligibleMembersForExpense(members, '2026-03-01', ['m4']);
    expect(overridden.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
  });

  it('includes early leaver on exit day and excludes after exit day', () => {
    const onExitDay = getEligibleMembersForExpense(members, '2026-03-03T23:00:00.000Z');
    expect(onExitDay.map((m) => m.id)).toContain('m3');

    const afterExitDay = getEligibleMembersForExpense(members, '2026-03-04');
    expect(afterExitDay.map((m) => m.id)).not.toContain('m3');
  });

  it('computes equal split with deterministic uneven rounding (10000 / 3 = 3334 + 3333 + 3333)', () => {
    const splits = computeEqualSplit(10000, ['c', 'a', 'b']);
    expect(splits).toEqual({
      a: 3334,
      b: 3333,
      c: 3333,
    });
    const sum = Object.values(splits).reduce((acc, v) => acc + v, 0);
    expect(sum).toBe(10000);
  });

  it('handles partial splits, duplicate participant IDs, and empty participants', () => {
    const partial = computeEqualSplit(100, ['u2', 'u1', 'u2']);
    expect(partial).toEqual({ u1: 50, u2: 50 });
    expect(computeEqualSplit(100, [])).toEqual({});
  });

  it('validates exact splits accurately', () => {
    expect(validateExactSplit(1000, { a: 600, b: 400 })).toEqual({
      valid: true,
      sumMinor: 1000,
      diffMinor: 0,
    });

    expect(validateExactSplit(1000, { a: 600, b: 350 })).toEqual({
      valid: false,
      sumMinor: 950,
      diffMinor: 50,
    });

    expect(validateExactSplit(1000, { a: 1200, b: -200 }).valid).toBe(false);
    expect(validateExactSplit(1000, { a: 500.5, b: 499.5 }).valid).toBe(false);
  });
});

describe('settlement-engine.ts', () => {
  it('handles payer included in split so payer never owes themselves', () => {
    const alice = makeMember('a', 'Alice', '2026-01-01');
    const bob = makeMember('b', 'Bob', '2026-01-01');
    const expense = makeExpense({
      id: 'e1',
      baseAmountMinor: 10000,
      date: '2026-01-01',
      paidByMemberId: 'a',
      splits: computeEqualSplit(10000, ['a', 'b']),
    });

    const balances = computeMemberBalances([alice, bob], [expense]);
    expect(balances).toEqual([
      { memberId: 'a', name: 'Alice', paidMinor: 10000, consumedMinor: 5000, netMinor: 5000 },
      { memberId: 'b', name: 'Bob', paidMinor: 0, consumedMinor: 5000, netMinor: -5000 },
    ]);

    const txs = computeMinimizedSettlements(balances, 'trip-1', 'INR');
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({
      fromMemberId: 'b',
      toMemberId: 'a',
      amountMinor: 5000,
      currency: 'INR',
      isSettled: false,
    });
  });

  it('simplifies circular debts (A->B->C->A) to minimal <= N-1 zero-sum transactions', () => {
    const a = makeMember('a', 'A', '2026-01-01');
    const b = makeMember('b', 'B', '2026-01-01');
    const c = makeMember('c', 'C', '2026-01-01');

    // Equal circular cycle: A pays 1000 for B, B pays 1000 for C, C pays 1000 for A -> 0 settlements
    const cycleExpenses = [
      makeExpense({ id: 'e1', baseAmountMinor: 1000, date: '2026-01-01', paidByMemberId: 'a', splits: { b: 1000 } }),
      makeExpense({ id: 'e2', baseAmountMinor: 1000, date: '2026-01-01', paidByMemberId: 'b', splits: { c: 1000 } }),
      makeExpense({ id: 'e3', baseAmountMinor: 1000, date: '2026-01-01', paidByMemberId: 'c', splits: { a: 1000 } }),
    ];
    const zeroBalances = computeMemberBalances([a, b, c], cycleExpenses);
    expect(computeMinimizedSettlements(zeroBalances, 'trip-1', 'USD')).toEqual([]);

    // Asymmetric circular cycle: A pays 2000 for B, B pays 1000 for C, C pays 500 for A
    // Nets: A = +1500, B = -1000, C = -500 -> B pays A 1000, C pays A 500 (2 <= N-1)
    const asymExpenses = [
      makeExpense({ id: 'e1', baseAmountMinor: 2000, date: '2026-01-01', paidByMemberId: 'a', splits: { b: 2000 } }),
      makeExpense({ id: 'e2', baseAmountMinor: 1000, date: '2026-01-01', paidByMemberId: 'b', splits: { c: 1000 } }),
      makeExpense({ id: 'e3', baseAmountMinor: 500, date: '2026-01-01', paidByMemberId: 'c', splits: { a: 500 } }),
    ];
    const asymBalances = computeMemberBalances([a, b, c], asymExpenses);
    const txs = computeMinimizedSettlements(asymBalances, 'trip-1', 'USD');
    expect(txs.length).toBeLessThanOrEqual(2);
    expect(txs).toHaveLength(2);
    expect(txs.map((t) => ({ from: t.fromMemberId, to: t.toMemberId, amount: t.amountMinor }))).toEqual([
      { from: 'b', to: 'a', amount: 1000 },
      { from: 'c', to: 'a', amount: 500 },
    ]);
  });

  it('computes exact balances, settlements, and analytics for the Rajasthan Demo Trip', () => {
    const aman = makeMember('aman', 'Aman', '2026-03-01', null, 'admin');
    const riya = makeMember('riya', 'Riya', '2026-03-01');
    const karan = makeMember('karan', 'Karan', '2026-03-01');
    const neha = makeMember('neha', 'Neha', '2026-03-04');
    const members = [aman, riya, karan, neha];

    const hotelEligible = getEligibleMembersForExpense(members, '2026-03-01').map((m) => m.id);
    const dinnerEligible = getEligibleMembersForExpense(members, '2026-03-02').map((m) => m.id);
    const scooterEligible = getEligibleMembersForExpense(members, '2026-03-04').map((m) => m.id);

    expect(hotelEligible).toEqual(['aman', 'riya', 'karan']);
    expect(dinnerEligible).toEqual(['aman', 'riya', 'karan']);
    expect(scooterEligible).toEqual(['aman', 'riya', 'karan', 'neha']);

    const expenses: Expense[] = [
      makeExpense({
        id: 'exp-hotel',
        title: 'Jaipur Hotel Booking',
        category: 'stay',
        baseAmountMinor: 900000, // ₹9,000
        date: '2026-03-01',
        paidByMemberId: 'aman',
        isFixedAdvance: true,
        splits: computeEqualSplit(900000, hotelEligible),
      }),
      makeExpense({
        id: 'exp-dinner',
        title: 'Jaipur Dinner',
        category: 'food',
        baseAmountMinor: 240000, // ₹2,400
        date: '2026-03-02',
        paidByMemberId: 'riya',
        splits: computeEqualSplit(240000, dinnerEligible),
      }),
      makeExpense({
        id: 'exp-scooter',
        title: 'Scooter Rental',
        category: 'transport',
        baseAmountMinor: 120000, // ₹1,200
        date: '2026-03-04',
        paidByMemberId: 'karan',
        splits: computeEqualSplit(120000, scooterEligible),
      }),
    ];

    const balances = computeMemberBalances(members, expenses);
    expect(balances).toEqual([
      { memberId: 'aman', name: 'Aman', paidMinor: 900000, consumedMinor: 410000, netMinor: 490000 },
      { memberId: 'riya', name: 'Riya', paidMinor: 240000, consumedMinor: 410000, netMinor: -170000 },
      { memberId: 'karan', name: 'Karan', paidMinor: 120000, consumedMinor: 410000, netMinor: -290000 },
      { memberId: 'neha', name: 'Neha', paidMinor: 0, consumedMinor: 30000, netMinor: -30000 },
    ]);

    const netSum = balances.reduce((acc, b) => acc + b.netMinor, 0);
    expect(netSum).toBe(0);

    const settlements = computeMinimizedSettlements(balances, 'rajasthan-demo', 'INR');
    expect(settlements.length).toBeLessThanOrEqual(3);
    expect(settlements.map((s) => ({ from: s.fromMemberId, to: s.toMemberId, amount: s.amountMinor }))).toEqual([
      { from: 'karan', to: 'aman', amount: 290000 },
      { from: 'riya', to: 'aman', amount: 170000 },
      { from: 'neha', to: 'aman', amount: 30000 },
    ]);

    const analytics = computeTripAnalytics(members, expenses);
    expect(analytics.totalMinor).toBe(1260000);
    expect(analytics.perPersonAvgMinor).toBe(315000);
    expect(analytics.byCategory).toEqual([
      { category: 'stay', amountMinor: 900000 },
      { category: 'food', amountMinor: 240000 },
      { category: 'transport', amountMinor: 120000 },
    ]);
    expect(analytics.byDay).toEqual([
      { date: '2026-03-01', amountMinor: 900000 },
      { date: '2026-03-02', amountMinor: 240000 },
      { date: '2026-03-04', amountMinor: 120000 },
    ]);
  });
});
