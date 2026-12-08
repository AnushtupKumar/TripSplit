import type { Expense, ExpenseCategory, SettlementTransaction, TripMember } from '@/types/trip';
import { normalizeDateDay } from './split-engine';

export interface MemberBalance {
  memberId: string;
  name: string;
  paidMinor: number;
  consumedMinor: number;
  netMinor: number;
}

export interface CategoryBreakdown {
  category: ExpenseCategory;
  amountMinor: number;
}

export interface DayBreakdown {
  date: string;
  amountMinor: number;
}

export interface TripAnalytics {
  totalMinor: number;
  perPersonAvgMinor: number;
  byCategory: CategoryBreakdown[];
  byDay: DayBreakdown[];
  memberBreakdown: MemberBalance[];
}

/**
 * Compute each member's paid, consumed, and net balance in base-currency integer minor units.
 * netMinor = paidMinor - consumedMinor.
 * Payer's own share in `expense.splits` is included in `consumedMinor` so the payer never owes themselves.
 */
export function computeMemberBalances(
  members: TripMember[],
  expenses: Expense[]
): MemberBalance[] {
  const balanceMap = new Map<string, MemberBalance>();

  for (const member of members) {
    balanceMap.set(member.id, {
      memberId: member.id,
      name: member.name,
      paidMinor: 0,
      consumedMinor: 0,
      netMinor: 0,
    });
  }

  for (const expense of expenses) {
    const payer = balanceMap.get(expense.paidByMemberId);
    if (payer) {
      payer.paidMinor += expense.baseAmountMinor;
    }

    for (const [memberId, shareMinor] of Object.entries(expense.splits)) {
      const participant = balanceMap.get(memberId);
      if (participant) {
        participant.consumedMinor += shareMinor;
      }
    }
  }

  for (const balance of balanceMap.values()) {
    balance.netMinor = balance.paidMinor - balance.consumedMinor;
  }

  return Array.from(balanceMap.values());
}

/**
 * Simplify group debts using greedy largest-creditor / largest-debtor matching in integer minor units.
 * Handles circular debts (A->B->C->A), produces at most N-1 transactions, and preserves exact zero-sum.
 */
export function computeMinimizedSettlements(
  balances: MemberBalance[],
  tripId: string,
  currency: string
): SettlementTransaction[] {
  const creditors: { memberId: string; amount: number }[] = [];
  const debtors: { memberId: string; amount: number }[] = [];

  for (const b of balances) {
    if (b.netMinor > 0) {
      creditors.push({ memberId: b.memberId, amount: b.netMinor });
    } else if (b.netMinor < 0) {
      debtors.push({ memberId: b.memberId, amount: -b.netMinor });
    }
  }

  const sortDesc = (a: { memberId: string; amount: number }, b: { memberId: string; amount: number }) =>
    b.amount - a.amount || a.memberId.localeCompare(b.memberId);

  const transactions: SettlementTransaction[] = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(sortDesc);
    debtors.sort(sortDesc);

    const creditor = creditors[0];
    const debtor = debtors[0];
    const transferMinor = Math.min(creditor.amount, debtor.amount);

    if (transferMinor > 0) {
      transactions.push({
        id: `${tripId}__${debtor.memberId}__${creditor.memberId}`,
        tripId,
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountMinor: transferMinor,
        currency,
        isSettled: false,
        settledAt: null,
      });
    }

    creditor.amount -= transferMinor;
    debtor.amount -= transferMinor;

    if (creditor.amount === 0) {
      creditors.shift();
    }
    if (debtor.amount === 0) {
      debtors.shift();
    }
  }

  return transactions;
}

/**
 * Compute trip-level spending analytics: totals, per-person average, category breakdown,
 * daily spend timeline, and per-member balances.
 */
export function computeTripAnalytics(
  members: TripMember[],
  expenses: Expense[]
): TripAnalytics {
  let totalMinor = 0;
  const categoryMap = new Map<ExpenseCategory, number>();
  const dayMap = new Map<string, number>();

  for (const expense of expenses) {
    totalMinor += expense.baseAmountMinor;

    const prevCat = categoryMap.get(expense.category) ?? 0;
    categoryMap.set(expense.category, prevCat + expense.baseAmountMinor);

    const day = normalizeDateDay(expense.date);
    const prevDay = dayMap.get(day) ?? 0;
    dayMap.set(day, prevDay + expense.baseAmountMinor);
  }

  const byCategory: CategoryBreakdown[] = Array.from(categoryMap.entries())
    .map(([category, amountMinor]) => ({ category, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.category.localeCompare(b.category));

  const byDay: DayBreakdown[] = Array.from(dayMap.entries())
    .map(([date, amountMinor]) => ({ date, amountMinor }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const memberBreakdown = computeMemberBalances(members, expenses);
  const perPersonAvgMinor = members.length > 0 ? Math.round(totalMinor / members.length) : 0;

  return {
    totalMinor,
    perPersonAvgMinor,
    byCategory,
    byDay,
    memberBreakdown,
  };
}
