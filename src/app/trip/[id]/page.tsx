"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  Loader2,
  MapPin,
  Plus,
  Receipt,
  RotateCcw,
  Route,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { ThemeToggle } from "@/components/theme-toggle";
import { AddExpenseSheet } from "@/components/trip/add-expense-sheet";
import { ExpenseList } from "@/components/trip/expense-list";
import { MembersPanel } from "@/components/trip/members-panel";
import { RoutePlanner } from "@/components/trip/route-planner";
import { SettlementPanel } from "@/components/trip/settlement-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  addExpense,
  addStop,
  closeTrip,
  deleteExpense,
  deleteStop,
  insertStopBetween,
  reorderStops,
  reopenTrip,
  seedRajasthanDemoTrip,
  subscribeToTrip,
  toggleSettlementMark,
  updateExpense,
  updateMember,
  updateStop,
  type TripBundle,
} from "@/lib/data/trip-repository";
import { ensureSignedIn, isFirebaseConfigured } from "@/lib/firebase/config";
import { formatMoney } from "@/lib/finance/currency";
import { computeMemberBalances } from "@/lib/finance/settlement-engine";
import type { Expense, RouteStop, TripMember } from "@/types/trip";

type TripTab = "route" | "expenses" | "settlement" | "members";

export default function TripWorkspacePage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-background text-foreground p-6">
          <div className="mx-auto max-w-6xl space-y-6">
            <Skeleton className="h-14 w-full rounded-xl" />
            <div className="grid gap-4 lg:grid-cols-2">
              <Skeleton className="h-72 w-full rounded-xl" />
              <Skeleton className="h-72 w-full rounded-xl" />
            </div>
          </div>
        </div>
      }
    >
      <TripWorkspaceContent />
    </React.Suspense>
  );
}

function TripWorkspaceContent() {
  const params = useParams<{ id: string }>();
  const tripId = typeof params?.id === "string" ? decodeURIComponent(params.id) : "";

  const [bundle, setBundle] = React.useState<TripBundle>({
    trip: null,
    members: [],
    stops: [],
    expenses: [],
  });
  const [loading, setLoading] = React.useState(() => Boolean(tripId));
  const [error, setError] = React.useState<string | null>(null);
  const [uid, setUid] = React.useState<string | null>(null);
  const [storedMemberId, setStoredMemberId] = React.useState<string | null>(null);
  const [demoMemberId, setDemoMemberId] = React.useState<string | null>(null);
  const [expenseDefaultStopId, setExpenseDefaultStopId] = React.useState<string | null>(null);

  const [activeTab, setActiveTab] = React.useState<TripTab>("route");
  const [expenseSheetOpen, setExpenseSheetOpen] = React.useState(false);
  const [editingExpense, setEditingExpense] = React.useState<Expense | null>(null);
  const [copiedCode, setCopiedCode] = React.useState(false);
  const [resettingDemo, setResettingDemo] = React.useState(false);

  React.useEffect(() => {
    if (!tripId) {
      return;
    }

    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function init() {
      try {
        const signedInUid = await ensureSignedIn();
        if (!active) return;
        setUid(signedInUid);

        try {
          const saved = window.localStorage.getItem(`tripsplit_member_${tripId}`);
          if (saved) setStoredMemberId(saved);
        } catch {
          // Ignore storage errors
        }

        unsubscribe = subscribeToTrip(
          tripId,
          (nextBundle) => {
            if (!active) return;
            setBundle(nextBundle);
            setError(null);
            setLoading(false);
          },
          (err) => {
            if (!active) return;
            setError(err.message);
            setLoading(false);
          }
        );
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load trip.");
        setLoading(false);
      }
    }

    void init();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [tripId]);

  const { trip, members, stops, expenses } = bundle;

  // Resolve currentMember:
  // 1. In demo trips, allow evaluator role switcher (`demoMemberId`)
  // 2. Match stored `tripsplit_member_${tripId}`
  // 3. Match `member.userId === uid`
  // 4. Fallback to first admin if demo
  const currentMember: TripMember | null = React.useMemo(() => {
    if (members.length === 0) return null;
    if (trip?.isDemo && demoMemberId) {
      const switched = members.find((m) => m.id === demoMemberId);
      if (switched) return switched;
    }
    if (storedMemberId) {
      const stored = members.find((m) => m.id === storedMemberId);
      if (stored) return stored;
    }
    if (uid) {
      const byUid = members.find((m) => m.userId === uid);
      if (byUid) return byUid;
    }
    if (trip?.isDemo) {
      return members.find((m) => m.role === "admin") ?? members[0];
    }
    return null;
  }, [members, trip?.isDemo, demoMemberId, storedMemberId, uid]);

  async function handleCopyInviteCode() {
    if (!trip?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(trip.inviteCode);
      setCopiedCode(true);
      toast.success(`Invite code ${trip.inviteCode} copied!`);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error("Could not copy invite code.");
    }
  }

  async function handleResetDemo() {
    setResettingDemo(true);
    try {
      await seedRajasthanDemoTrip(true);
      setDemoMemberId(null);
      toast.success("Rajasthan Demo Trip reset to initial state.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset demo.");
    } finally {
      setResettingDemo(false);
    }
  }

  function handleOpenAddExpense() {
    setEditingExpense(null);
    setExpenseDefaultStopId(null);
    setExpenseSheetOpen(true);
  }

  function handleOpenAddExpenseForStop(stopId: string) {
    setEditingExpense(null);
    setExpenseDefaultStopId(stopId);
    setExpenseSheetOpen(true);
  }

  function handleEditExpense(expense: Expense) {
    setEditingExpense(expense);
    setExpenseDefaultStopId(expense.stopId ?? null);
    setExpenseSheetOpen(true);
  }

  async function handleSaveExpense(
    data: Omit<Expense, "id" | "tripId" | "createdAt" | "updatedAt">,
    editingId?: string
  ) {
    if (editingId) {
      await updateExpense(tripId, editingId, data);
    } else {
      await addExpense(tripId, data);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <header className="border-b">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Skeleton className="h-6 w-48" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-9 w-9 rounded-md" />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
          <Skeleton className="h-10 w-full max-w-md" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        </main>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="min-h-screen flex flex-col bg-background text-foreground">
        <header className="border-b">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Button asChild variant="ghost" size="sm" className="gap-1.5">
              <Link href="/">
                <ArrowLeft className="size-4" />
                Back to Hub
              </Link>
            </Button>
            <ThemeToggle />
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="size-5 text-destructive" />
                {error ? "Failed to Load Trip" : "Trip Not Found"}
              </CardTitle>
              <CardDescription>
                {error ||
                  "This trip does not exist or hasn't been synced to this browser yet. If you have an invite code, join from the hub."}
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex gap-2">
              <Button asChild className="w-full">
                <Link href="/">Return to Trip Hub</Link>
              </Button>
            </CardFooter>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground pb-20 sm:pb-6">
      {/* Persistent Responsive Header */}
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Left: Back + Title + Origin->Dest */}
            <div className="flex items-center gap-2.5 min-w-0">
              <Button asChild variant="ghost" size="icon" className="shrink-0" title="Back to Hub">
                <Link href="/">
                  <ArrowLeft className="size-4" />
                  <span className="sr-only">Back to Hub</span>
                </Link>
              </Button>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="truncate text-base font-bold sm:text-lg">{trip.name}</h1>
                  <Badge
                    variant={trip.status === "closed" ? "secondary" : "default"}
                    className="capitalize text-[11px]"
                  >
                    {trip.status}
                  </Badge>
                  {trip.isDemo && (
                    <Badge variant="outline" className="gap-1 text-[11px] border-primary/30 text-primary">
                      <Sparkles className="size-3" />
                      Demo
                    </Badge>
                  )}
                </div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                  <MapPin className="size-3 shrink-0 text-primary" />
                  <span>
                    {trip.origin || "Origin"} &rarr; {trip.destination || "Destination"}
                  </span>
                  <span className="mx-1">&middot;</span>
                  <span>{trip.baseCurrency}</span>
                </p>
              </div>
            </div>

            {/* Right: Pills, Evaluator Switcher, Reset Demo, ThemeToggle */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Invite Code Copy Pill */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyInviteCode}
                className="h-8 gap-1.5 font-mono text-xs"
                title="Copy invite code"
              >
                {copiedCode ? (
                  <Check className="size-3.5 text-emerald-500" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                <span>{trip.inviteCode}</span>
              </Button>

              {/* Live Sync Badge */}
              <Badge variant="secondary" className="hidden md:inline-flex h-8 gap-1.5 px-2.5 font-normal">
                <span
                  className={`size-2 rounded-full animate-pulse ${
                    isFirebaseConfigured ? "bg-emerald-500" : "bg-sky-500"
                  }`}
                />
                {isFirebaseConfigured ? "Firestore Live" : "Local Real-Time"}
              </Badge>

              {/* Demo Evaluator Role Switcher */}
              {trip.isDemo && members.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Select
                    value={currentMember?.id ?? ""}
                    onValueChange={(val) => {
                      setDemoMemberId(val);
                      const target = members.find((m) => m.id === val);
                      if (target) {
                        toast.info(`Viewing as ${target.name} (${target.role})`);
                      }
                    }}
                  >
                    <SelectTrigger
                      className="h-8 w-[165px] text-xs"
                      aria-label="Switch demo member perspective"
                    >
                      <Eye className="size-3.5 text-primary shrink-0" />
                      <SelectValue placeholder="View as..." />
                    </SelectTrigger>
                    <SelectContent>
                      {members.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} ({m.role === "admin" ? "Admin" : "Member"})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleResetDemo}
                    disabled={resettingDemo}
                    className="h-8 gap-1.5 text-xs"
                  >
                    {resettingDemo ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="size-3.5" />
                    )}
                    <span className="hidden sm:inline">Reset Demo</span>
                  </Button>
                </div>
              )}

              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Tabs */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 sm:px-6">
        {/* Persistent Live Summary Strip */}
        {(() => {
          const totalSpendMinor = expenses.reduce(
            (sum, exp) => sum + exp.baseAmountMinor,
            0
          );
          const balances = computeMemberBalances(members, expenses);
          const myBalance = currentMember
            ? balances.find((b) => b.memberId === currentMember.id)
            : null;
          const activeMembersCount = members.filter(
            (m) => m.isActive && !m.leftAt
          ).length;

          return (
            <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setActiveTab("expenses")}
                className="rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Total Spend</span>
                  <Receipt className="size-3.5" />
                </div>
                <div className="mt-1 font-mono text-base font-bold sm:text-lg">
                  {formatMoney(totalSpendMinor, trip.baseCurrency)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("settlement")}
                className="rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {currentMember ? `${currentMember.name}'s Net` : "Your Net"}
                  </span>
                  <Wallet className="size-3.5" />
                </div>
                <div
                  className={`mt-1 font-mono text-base font-bold sm:text-lg ${
                    !myBalance || myBalance.netMinor === 0
                      ? "text-muted-foreground"
                      : myBalance.netMinor > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {!myBalance
                    ? "—"
                    : myBalance.netMinor > 0
                      ? `+${formatMoney(myBalance.netMinor, trip.baseCurrency)}`
                      : myBalance.netMinor < 0
                        ? `-${formatMoney(Math.abs(myBalance.netMinor), trip.baseCurrency)}`
                        : "Settled"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("route")}
                className="rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Route Stops</span>
                  <Route className="size-3.5" />
                </div>
                <div className="mt-1 font-mono text-base font-bold sm:text-lg">
                  {stops.length}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("members")}
                className="rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Active Members</span>
                  <Users className="size-3.5" />
                </div>
                <div className="mt-1 font-mono text-base font-bold sm:text-lg">
                  {activeMembersCount}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    / {members.length}
                  </span>
                </div>
              </button>
            </div>
          );
        })()}

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as TripTab)}
          className="space-y-5"
        >
          {/* Desktop / Tablet Tab Bar */}
          <div className="hidden sm:flex items-center justify-between gap-4">
            <TabsList>
              <TabsTrigger value="route" className="gap-1.5">
                <Route className="size-4" />
                Route
                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                  {stops.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="expenses" className="gap-1.5">
                <Receipt className="size-4" />
                Expenses
                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                  {expenses.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="settlement" className="gap-1.5">
                <Wallet className="size-4" />
                Balances &amp; Settle
              </TabsTrigger>
              <TabsTrigger value="members" className="gap-1.5">
                <Users className="size-4" />
                Members
                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                  {members.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            {trip.status !== "closed" && (
              <Button size="sm" onClick={handleOpenAddExpense} className="gap-1.5">
                <Plus className="size-4" />
                Add Expense
              </Button>
            )}
          </div>

          <TabsContent value="route" className="mt-0">
            <RoutePlanner
              trip={trip}
              stops={stops}
              expenses={expenses}
              isClosed={trip.status === "closed"}
              onAddExpenseForStop={handleOpenAddExpenseForStop}
              onAddStop={(stop: Omit<RouteStop, "id" | "tripId">) =>
                addStop(tripId, stop)
              }
              onInsertStopBetween={(
                prevOrder: number,
                nextOrder: number | null,
                stop: Omit<RouteStop, "id" | "tripId" | "order">
              ) => insertStopBetween(tripId, prevOrder, nextOrder, stop)}
              onReorderStops={(orderedIds: string[]) => reorderStops(tripId, orderedIds)}
              onUpdateStop={(stopId: string, patch: Partial<RouteStop>) =>
                updateStop(tripId, stopId, patch)
              }
              onDeleteStop={(stopId: string) => deleteStop(tripId, stopId)}
            />
          </TabsContent>

          <TabsContent value="expenses" className="mt-0">
            <ExpenseList
              trip={trip}
              members={members}
              stops={stops}
              expenses={expenses}
              currentMember={currentMember}
              onOpenAdd={handleOpenAddExpense}
              onEditExpense={handleEditExpense}
              onDeleteExpense={(expenseId: string) => deleteExpense(tripId, expenseId)}
            />
          </TabsContent>

          <TabsContent value="settlement" className="mt-0">
            <SettlementPanel
              trip={trip}
              members={members}
              expenses={expenses}
              currentMember={currentMember}
              onCloseTrip={() => closeTrip(tripId)}
              onReopenTrip={() => reopenTrip(tripId)}
              onToggleSettlementMark={(txKey: string, settled: boolean) =>
                toggleSettlementMark(tripId, txKey, settled)
              }
            />
          </TabsContent>

          <TabsContent value="members" className="mt-0">
            <MembersPanel
              trip={trip}
              members={members}
              currentMember={currentMember}
              onUpdateMember={(memberId: string, patch: Partial<TripMember>) =>
                updateMember(tripId, memberId, patch)
              }
            />
          </TabsContent>
        </Tabs>
      </main>

      {/* Mobile Floating + Add Expense Button */}
      {trip.status !== "closed" && (
        <Button
          size="lg"
          onClick={handleOpenAddExpense}
          className="fixed bottom-20 right-4 z-30 rounded-full shadow-lg sm:hidden gap-1.5"
        >
          <Plus className="size-4" />
          Add Expense
        </Button>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Trip sections"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur sm:hidden"
      >
        <div className="grid grid-cols-4 h-16">
          <button
            type="button"
            onClick={() => setActiveTab("route")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === "route" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Route className="size-4" />
            <span>Route</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("expenses")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === "expenses" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Receipt className="size-4" />
            <span>Expenses</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settlement")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === "settlement" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Wallet className="size-4" />
            <span>Settle</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("members")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === "members" ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <Users className="size-4" />
            <span>Members</span>
          </button>
        </div>
      </nav>

      {/* Add / Edit Expense Dialog */}
      <AddExpenseSheet
        open={expenseSheetOpen}
        onOpenChange={(open) => {
          setExpenseSheetOpen(open);
          if (!open) {
            setEditingExpense(null);
            setExpenseDefaultStopId(null);
          }
        }}
        trip={trip}
        members={members}
        stops={stops}
        defaultStopId={expenseDefaultStopId}
        currentMember={currentMember}
        editingExpense={editingExpense}
        onSave={handleSaveExpense}
      />
    </div>
  );
}
