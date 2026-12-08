export type MemberRole = 'admin' | 'member';

export type TravelMode = 'car' | 'bus' | 'train' | 'flight' | 'bike' | 'walk';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'exact';

export type TripStatus = 'active' | 'closed';

export interface Trip {
  id: string;
  name: string;
  description?: string;
  origin?: string;
  destination?: string;
  baseCurrency: string;
  startDate: string; // ISO date string
  endDate: string; // ISO date string
  inviteCode: string;
  status: TripStatus;
  isDemo?: boolean;
  settledTransactionKeys?: string[];
  createdBy: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  isArchived?: boolean;
}

export interface TripMember {
  id: string;
  tripId: string;
  userId?: string;
  name: string;
  email?: string;
  role: MemberRole;
  joinedAt: string; // ISO timestamp
  leftAt: string | null; // ISO timestamp or null if still active
  isActive: boolean;
  avatarColor: string;
  upiId?: string;
}

export interface RouteStop {
  id: string;
  tripId: string;
  name: string;
  location?: string;
  order: number;
  arrivalAt: string | null; // ISO timestamp
  departureAt: string | null; // ISO timestamp
  durationLabel: string;
  notes: string;
  travelModeToNext: TravelMode | null;
  lat?: number;
  lng?: number;
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  description?: string;
  amountMinor: number; // integer minor units (e.g. cents)
  currency: string;
  exchangeRateToBase: number;
  baseAmountMinor: number; // integer minor units in trip baseCurrency
  category: ExpenseCategory;
  date: string; // ISO date/timestamp
  paidByMemberId: string;
  splitType: SplitType;
  splits: Record<string, number>; // memberId -> amountMinor (or share) in baseCurrency
  isFixedAdvance: boolean;
  stopId?: string | null;
  adminOverrideIncludedIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SettlementTransaction {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  currency: string;
  isSettled: boolean;
  settledAt?: string | null;
  note?: string;
}
