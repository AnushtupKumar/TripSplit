import type { Expense, RouteStop, Trip, TripMember } from '@/types/trip';

export const RAJASTHAN_DEMO_TRIP_ID = 'demo-rajasthan-trip';
export const RAJASTHAN_DEMO_INVITE_CODE = 'RAJASTHAN';

export interface RajasthanDemoBundle {
  trip: Trip;
  members: TripMember[];
  stops: RouteStop[];
  expenses: Expense[];
}

/**
 * Deterministic builder for the Section 9 "Rajasthan Trip" (Day 1–6) scenario:
 * - Late joiner (Neha joins on Day 4)
 * - Fixed advance hotel booking (Day 1, excluded from Neha's share)
 * - Route stops with real coordinates: Delhi -> Jaipur -> Ajmer -> Pushkar -> Udaipur
 */
export function buildRajasthanDemoTrip(creatorUserId = 'demo-user-aman'): RajasthanDemoBundle {
  const tripId = RAJASTHAN_DEMO_TRIP_ID;

  const day1 = '2025-11-10T06:00:00.000Z';
  const day2 = '2025-11-11T10:00:00.000Z';
  const day2Dinner = '2025-11-11T20:00:00.000Z';
  const day3 = '2025-11-12T09:00:00.000Z';
  const day4 = '2025-11-13T08:00:00.000Z';
  const day4Scooter = '2025-11-13T11:30:00.000Z';
  const day5 = '2025-11-14T09:30:00.000Z';
  const day6 = '2025-11-15T18:00:00.000Z';

  const trip: Trip = {
    id: tripId,
    name: 'Rajasthan Royal Circuit',
    description:
      '6-day group road & rail trip across Jaipur, Ajmer, Pushkar, and Udaipur with late-joiner and fixed-advance split rules.',
    origin: 'Delhi',
    destination: 'Udaipur',
    baseCurrency: 'INR',
    startDate: '2025-11-10',
    endDate: '2025-11-15',
    inviteCode: RAJASTHAN_DEMO_INVITE_CODE,
    status: 'active',
    isDemo: true,
    settledTransactionKeys: [],
    createdBy: creatorUserId,
    createdAt: day1,
    updatedAt: day4Scooter,
  };

  const members: TripMember[] = [
    {
      id: 'demo-member-aman',
      tripId,
      userId: creatorUserId,
      name: 'Aman',
      role: 'admin',
      joinedAt: day1,
      leftAt: null,
      isActive: true,
      avatarColor: '#2563eb',
      upiId: 'aman.trip@okaxis',
    },
    {
      id: 'demo-member-riya',
      tripId,
      name: 'Riya',
      role: 'member',
      joinedAt: day1,
      leftAt: null,
      isActive: true,
      avatarColor: '#db2777',
      upiId: 'riya.pay@okicici',
    },
    {
      id: 'demo-member-karan',
      tripId,
      name: 'Karan',
      role: 'member',
      joinedAt: day1,
      leftAt: null,
      isActive: true,
      avatarColor: '#059669',
      upiId: 'karan@okhdfcbank',
    },
    {
      id: 'demo-member-neha',
      tripId,
      name: 'Neha',
      role: 'member',
      joinedAt: day4,
      leftAt: null,
      isActive: true,
      avatarColor: '#d97706',
    },
  ];

  const stops: RouteStop[] = [
    {
      id: 'demo-stop-delhi',
      tripId,
      name: 'Delhi',
      location: 'New Delhi Railway Station, Delhi',
      order: 1000,
      arrivalAt: '2025-11-10T05:30:00.000Z',
      departureAt: '2025-11-10T06:15:00.000Z',
      durationLabel: 'Start',
      notes: 'Early morning Shatabdi Express departure to Jaipur.',
      travelModeToNext: 'train',
      lat: 28.6139,
      lng: 77.209,
    },
    {
      id: 'demo-stop-jaipur',
      tripId,
      name: 'Jaipur',
      location: 'Jaipur, Rajasthan',
      order: 2000,
      arrivalAt: '2025-11-10T11:00:00.000Z',
      departureAt: day2,
      durationLabel: '2 Days',
      notes: 'Amber Fort, Hawa Mahal, and Johari Bazaar dinner.',
      travelModeToNext: 'car',
      lat: 26.9124,
      lng: 75.7873,
    },
    {
      id: 'demo-stop-ajmer',
      tripId,
      name: 'Ajmer',
      location: 'Ajmer, Rajasthan',
      order: 3000,
      arrivalAt: day3,
      departureAt: '2025-11-12T15:00:00.000Z',
      durationLabel: '6 Hours',
      notes: 'Cab stopover at Ana Sagar Lake and Dargah Sharif.',
      travelModeToNext: 'car',
      lat: 26.4499,
      lng: 74.6399,
    },
    {
      id: 'demo-stop-pushkar',
      tripId,
      name: 'Pushkar',
      location: 'Pushkar, Rajasthan',
      order: 4000,
      arrivalAt: '2025-11-12T16:00:00.000Z',
      departureAt: day5,
      durationLabel: '2 Days',
      notes: 'Neha joins on Day 4. Scooter rental around Pushkar Lake & Savitri Temple.',
      travelModeToNext: 'bus',
      lat: 26.4897,
      lng: 74.5511,
    },
    {
      id: 'demo-stop-udaipur',
      tripId,
      name: 'Udaipur',
      location: 'Udaipur, Rajasthan',
      order: 5000,
      arrivalAt: '2025-11-14T16:30:00.000Z',
      departureAt: day6,
      durationLabel: 'Final Stop',
      notes: 'Lake Pichola sunset boat ride & City Palace.',
      travelModeToNext: null,
      lat: 24.5854,
      lng: 73.7125,
    },
  ];

  const expenses: Expense[] = [
    {
      id: 'demo-exp-hotel',
      tripId,
      title: 'Jaipur Hotel Booking',
      description: 'Fixed advance booking for 2 nights in Jaipur (Day 1, pre-Neha)',
      amountMinor: 900000,
      currency: 'INR',
      exchangeRateToBase: 1,
      baseAmountMinor: 900000,
      category: 'stay',
      date: day1,
      paidByMemberId: 'demo-member-aman',
      splitType: 'equal',
      splits: {
        'demo-member-aman': 300000,
        'demo-member-riya': 300000,
        'demo-member-karan': 300000,
      },
      isFixedAdvance: true,
      stopId: 'demo-stop-jaipur',
      createdAt: day1,
      updatedAt: day1,
    },
    {
      id: 'demo-exp-dinner',
      tripId,
      title: 'Jaipur Dinner',
      description: 'Rajasthani thali dinner at Chokhi Dhani (Day 2)',
      amountMinor: 240000,
      currency: 'INR',
      exchangeRateToBase: 1,
      baseAmountMinor: 240000,
      category: 'food',
      date: day2Dinner,
      paidByMemberId: 'demo-member-riya',
      splitType: 'equal',
      splits: {
        'demo-member-aman': 80000,
        'demo-member-riya': 80000,
        'demo-member-karan': 80000,
      },
      isFixedAdvance: false,
      stopId: 'demo-stop-jaipur',
      createdAt: day2Dinner,
      updatedAt: day2Dinner,
    },
    {
      id: 'demo-exp-scooter',
      tripId,
      title: 'Scooter Rental',
      description: 'Pushkar local sightseeing scooters (Day 4, includes Neha)',
      amountMinor: 120000,
      currency: 'INR',
      exchangeRateToBase: 1,
      baseAmountMinor: 120000,
      category: 'transport',
      date: day4Scooter,
      paidByMemberId: 'demo-member-karan',
      splitType: 'equal',
      splits: {
        'demo-member-aman': 30000,
        'demo-member-riya': 30000,
        'demo-member-karan': 30000,
        'demo-member-neha': 30000,
      },
      isFixedAdvance: false,
      stopId: 'demo-stop-pushkar',
      createdAt: day4Scooter,
      updatedAt: day4Scooter,
    },
  ];

  return { trip, members, stops, expenses };
}
