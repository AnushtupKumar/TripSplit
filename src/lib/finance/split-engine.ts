import type { TripMember } from '@/types/trip';

/**
 * Normalize a YYYY-MM-DD date string or ISO timestamp to a YYYY-MM-DD calendar day string.
 * Ensures same-day joins/leaves are compared consistently regardless of time-of-day.
 */
export function normalizeDateDay(dateInput: string): string {
  const trimmed = dateInput.trim();
  const isoDateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoDateMatch) {
    return isoDateMatch[1];
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date string: ${dateInput}`);
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * Determine which trip members are eligible to be included in an expense on `expenseDate`.
 * A member is eligible if:
 *   (joinedDay <= expenseDay && (leftAt === null || leftDay >= expenseDay))
 *   OR adminOverrideIncludedIds includes member.id
 */
export function getEligibleMembersForExpense(
  members: TripMember[],
  expenseDate: string,
  adminOverrideIncludedIds?: string[]
): TripMember[] {
  const expenseDay = normalizeDateDay(expenseDate);
  const overrideSet = new Set(adminOverrideIncludedIds ?? []);

  return members.filter((member) => {
    if (overrideSet.has(member.id)) {
      return true;
    }

    const joinedDay = normalizeDateDay(member.joinedAt);
    if (joinedDay > expenseDay) {
      return false;
    }

    if (member.leftAt !== null) {
      const leftDay = normalizeDateDay(member.leftAt);
      if (leftDay < expenseDay) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Deterministically split `totalMinor` integer minor units equally among `participantIds`.
 * Distributes Math.floor(totalMinor / n) to each participant and adds +1 minor unit
 * to the first (totalMinor % n) sorted participantIds so sum(splits) === totalMinor ALWAYS.
 */
export function computeEqualSplit(
  totalMinor: number,
  participantIds: string[]
): Record<string, number> {
  if (!Number.isInteger(totalMinor)) {
    throw new Error(`totalMinor must be an integer, received: ${totalMinor}`);
  }

  const uniqueSorted = Array.from(new Set(participantIds)).sort();
  const n = uniqueSorted.length;

  if (n === 0) {
    return {};
  }

  const baseShare = Math.trunc(totalMinor / n);
  const remainder = totalMinor - baseShare * n;
  const extraCount = Math.abs(remainder);
  const step = remainder >= 0 ? 1 : -1;

  const splits: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    splits[uniqueSorted[i]] = baseShare + (i < extraCount ? step : 0);
  }

  return splits;
}

/**
 * Validate an exact split mapping against `totalMinor`.
 */
export function validateExactSplit(
  totalMinor: number,
  splits: Record<string, number>
): { valid: boolean; sumMinor: number; diffMinor: number } {
  const values = Object.values(splits);
  const allValidIntegers = values.every((v) => Number.isInteger(v) && v >= 0);
  const sumMinor = values.reduce((acc, v) => acc + v, 0);
  const diffMinor = totalMinor - sumMinor;

  return {
    valid: Number.isInteger(totalMinor) && allValidIntegers && diffMinor === 0,
    sumMinor,
    diffMinor,
  };
}
