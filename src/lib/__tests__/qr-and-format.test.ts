import { describe, expect, it } from 'vitest';
import {
  formatDisplayDate,
  getInitials,
  toDateTimeLocalValue,
} from '../format';
import { generateQrMatrix } from '../qr';
import {
  buildRajasthanDemoTrip,
  RAJASTHAN_DEMO_INVITE_CODE,
  RAJASTHAN_DEMO_TRIP_ID,
} from '../demo/rajasthan-trip';

describe('format.ts', () => {
  it('computes initials for single, multi-word, and empty names', () => {
    expect(getInitials('Aman')).toBe('A');
    expect(getInitials('Riya Sharma')).toBe('RS');
    expect(getInitials('  ')).toBe('?');
  });

  it('formats datetime-local strings and display dates safely', () => {
    const val = toDateTimeLocalValue('2025-11-10T10:30:00.000Z');
    expect(val).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(toDateTimeLocalValue('invalid-date')).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
    );
    expect(formatDisplayDate('invalid-date')).toBe('invalid-date');
    expect(formatDisplayDate('2025-11-10T10:30:00.000Z').length).toBeGreaterThan(
      5
    );
  });
});

describe('qr.ts', () => {
  it('generates a square QR matrix with valid finder patterns for UPI URIs', () => {
    const uri =
      'upi://pay?pa=aman.trip@okaxis&pn=Aman&am=2900.00&cu=INR&tn=TripSplit';
    const matrix = generateQrMatrix(uri);
    const n = matrix.length;
    expect(n).toBeGreaterThanOrEqual(21);
    expect(matrix.every((row) => row.length === n)).toBe(true);
    // Top-left finder pattern center (3,3) and corners (0,0), (0,6), (6,0) must be dark
    expect(matrix[0][0]).toBe(true);
    expect(matrix[0][6]).toBe(true);
    expect(matrix[6][0]).toBe(true);
    expect(matrix[3][3]).toBe(true);
  });
});

describe('rajasthan-trip.ts', () => {
  it('builds deterministic Section 9 Rajasthan Demo Trip with late joiner and stop links', () => {
    const bundle = buildRajasthanDemoTrip('user-aman');
    expect(bundle.trip.id).toBe(RAJASTHAN_DEMO_TRIP_ID);
    expect(bundle.trip.inviteCode).toBe(RAJASTHAN_DEMO_INVITE_CODE);
    expect(bundle.members).toHaveLength(4);
    expect(bundle.stops.map((s) => s.name)).toEqual([
      'Delhi',
      'Jaipur',
      'Ajmer',
      'Pushkar',
      'Udaipur',
    ]);
    expect(bundle.expenses).toHaveLength(3);
    expect(bundle.expenses[0].stopId).toBe('demo-stop-jaipur');
    expect(bundle.expenses[2].stopId).toBe('demo-stop-pushkar');
  });
});
