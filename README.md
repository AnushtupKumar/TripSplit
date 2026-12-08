

# TripSplit — Collaborative Group Trip Planner & Expense Settlement

**TripSplit** is a real-time collaborative group trip planner and expense-splitting web application built with Next.js, TypeScript, Tailwind CSS, and Firebase (with an automatic zero-config `localStorage` + `BroadcastChannel` real-time fallback).

It solves the messy reality of group travel: people join late, leave early, pay in different currencies, book non-refundable advance hotels, and need a fair, minimal settlement plan at the end of the trip.

---

## Core Features

1. **Collaborative Multi-Stop Route Planner**
   - Plan an origin-to-destination itinerary with ordered stops, arrival/departure timestamps, duration labels, travel modes (`car`, `bus`, `train`, `flight`, `bike`, `walk`), and notes.
   - Insert detour stops *between* existing stops with fractional order indexing.
   - Reorder stops, edit details inline, and auto-geocode locations via OpenStreetMap Nominatim.

2. **Invite-Link Onboarding & Member Lifecycle**
   - Shareable 6-character invite codes (and `/join/[code]` preview pages) that record each member's exact `joinedAt` timestamp.
   - Role management (`admin` / `member`), manual member addition for offline friends, and `leftAt` / reactivation controls for early leavers.

3. **Smart Expense Splitting (Late-Joiner & Fixed-Advance Aware)**
   - **Equal** and **Exact** split modes using integer minor-unit arithmetic (no floating-point rounding drift).
   - **Automatic eligibility**: members who joined *after* an expense date or left *before* an expense date are automatically excluded.
   - **Fixed Advance Override**: mark pre-booked expenses (e.g., Day 1 hotel booked in advance) so admins can lock specific participants regardless of join date.
   - **Admin Override**: manually include or exclude any member on any expense.

4. **Minimized Settlement & End-of-Trip Analytics**
   - Live net balance calculation (`Paid - Consumed`) for every member.
   - Greedy cash-flow minimization algorithm that settles all group debts in the minimum number of transfers.
   - Admin `"Close Trip & Generate Settlement"` workflow with interactive `"Mark as Settled"` tracking.

---

## Extra Features

- **Interactive Leaflet + OpenStreetMap Route Map**: Visualizes every geocoded stop with custom numbered pins, popups, and route polylines (rendered client-side with dynamic import).
- **1-Click Rajasthan Demo Trip + Reset**: Pre-populated 6-day *Rajasthan Royal Circuit* (`Delhi → Jaipur → Ajmer → Pushkar → Udaipur`) showcasing Aman (Admin), Riya, Karan, and Neha (Day 4 Late Joiner) with a 1-click **Reset Demo** button.
- **Evaluator Role Switcher in Demo**: Switch active perspective between **Aman (Admin)**, **Riya (Member)**, **Karan (Member)**, and **Neha (Late Joiner)** directly from the trip header to test admin controls vs. member views instantly.
- **Multi-Currency Conversion**: Log expenses in `INR`, `USD`, `EUR`, `GBP`, `JPY`, `AUD`, `CAD`, `SGD`, `THB`, or `AED` with automatic or custom exchange rates to the trip's base currency.
- **WhatsApp, CSV & Print Settlement Export**: Copy a formatted WhatsApp settlement summary, download a CSV report of expenses and transfers, or print a clean report.
- **1-Tap UPI Pay & Offline QR Codes**: Store optional member UPI IDs (`upiId`) to generate `upi://pay` deep links for mobile apps and scannable, zero-dependency SVG QR codes (`src/lib/qr.ts`) directly on Settlement cards.
- **Stop-Linked Expenses & Spend Badges**: Link any expense to a Route Stop, view total spend per stop directly on the Route timeline, and jump straight into pre-bound expense entry via each stop's `+ Expense` button.
- **Persistent Live Summary Strip & 1-Tap Presets**: Clickable 4-card summary strip (Total Spend, Your Net Balance, Route Stops, Active Members) above the workspace tabs, plus 1-tap expense presets (Dinner, Cab / Auto, Hotel Stay, Tickets, Tea / Snacks) for fast mobile entry.
- **Light & Dark Theme**: System-aware Light/Dark/System theme toggle powered by `next-themes` and Tailwind CSS v4.

---

## Demo Video & Screenshots

- **45-Second Demo Walkthrough Video (with Background Audio)**: [Watch `docs/tripsplit-demo.mp4`](./docs/tripsplit-demo.mp4) (1280×800 MP4 covering Light/Dark theme, Rajasthan multi-stop route & Leaflet map, late-joiner expense filtering, member invites, Recharts analytics, minimized settlement, and 1-tap UPI QR payment).

https://github.com/user-attachments/assets/29380eb3-61c1-4ee8-bbf5-ab2ae7437623

| Landing (Dark) | Route Planner & Leaflet Map |
| --- | --- |
| ![Landing Dark](./docs/screenshots/02_landing_dark.png) | ![Route Map](./docs/screenshots/03_route_map.png) |

| Late-Joiner Exclusion & Override | End-of-Trip Charts & UPI QR |
| --- | --- |
| ![Late Joiner](./docs/screenshots/07_late_joiner.png) | ![Settlement UPI QR](./docs/screenshots/12_upi_qr.png) |

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, TypeScript)
- **Styling & UI**: Tailwind CSS v4, shadcn/ui (Radix UI), Lucide React, Sonner toasts, `next-themes`
- **Backend & Real-Time Sync**: Firebase Firestore (`onSnapshot` + `runTransaction`) & Firebase Auth (Anonymous + Google Sign-In), with automatic `localStorage` + `BroadcastChannel` real-time fallback when Firebase env vars are omitted
- **Maps & Geocoding**: Leaflet + OpenStreetMap tiles + Nominatim geocoding API
- **Charts**: Recharts (Category breakdown, Daily spending trend, Paid vs. Consumed)
- **Testing**: Vitest (`src/lib/finance/__tests__/finance.test.ts`)

---

## Setup & Environment Variables

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment (Optional)

TripSplit works out-of-the-box without any API keys using its **Local Real-Time Sync** engine (`localStorage` + `BroadcastChannel` across browser tabs).

To enable **Cloud Firestore** and **Google Sign-In**, copy `.env.example` to `.env.local` and fill in your Firebase project credentials:

```bash
cp .env.example .env.local
```

Required variables in `.env.local`:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

If deploying Firestore security rules, use `firestore.rules` included in the repository root.

### 3. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## How Late-Joiner, Early-Leaver & Minimized Settlement Logic Works

1. **Integer Minor-Unit Arithmetic (`src/lib/finance/currency.ts`)**
   - All monetary values are stored and calculated in integer minor units (e.g., paise/cents; 0 decimals for `JPY`).
   - Equal splits distribute any remainder `1` minor unit at a time deterministically so `sum(splits) === baseAmountMinor` always holds.

2. **Date-Aware Eligibility (`src/lib/finance/split-engine.ts`)**
   - Both `expense.date` and `member.joinedAt` / `member.leftAt` are normalized to `YYYY-MM-DD` calendar days.
   - A member is eligible for an expense if:
     - `joinedDay <= expenseDay`, AND
     - `leftAt === null || expenseDay <= leftDay`.
   - If `adminOverrideIncludedIds` is present, that explicit list overrides date-based eligibility (useful for `isFixedAdvance` bookings like a Day 1 hotel where a late joiner's bed wasn't reserved, or conversely where an advance ticket *was* bought for them).

3. **Minimized Settlement Graph (`src/lib/finance/settlement-engine.ts`)**
   - Each member's net balance is `totalPaidBaseMinor - totalConsumedBaseMinor`.
   - Positive balances are **creditors**; negative balances are **debtors**.
   - A greedy two-pointer matcher pairs the largest debtor with the largest creditor, settling `min(debt, credit)` at each step, producing at most `N - 1` transactions with zero rounding loss.

---

## Testing & Verification

Run the finance engine unit tests (covering currency conversion, late-joiner/early-leaver eligibility, fixed-advance splits, and minimized settlements):

```bash
npm test
```

Run TypeScript type-checking and production build:

```bash
npx tsc --noEmit
npm run build
```
