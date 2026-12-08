"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Lock,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Smartphone,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  computeMemberBalances,
  computeMinimizedSettlements,
  computeTripAnalytics,
  type MemberBalance,
} from "@/lib/finance/settlement-engine";
import { formatMoney, fromMinorUnits } from "@/lib/finance/currency";
import { generateQrMatrix } from "@/lib/qr";
import type {
  Expense,
  ExpenseCategory,
  Trip,
  TripMember,
} from "@/types/trip";

export interface SettlementPanelProps {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  currentMember: TripMember | null;
  onCloseTrip: () => Promise<void>;
  onReopenTrip: () => Promise<void>;
  onToggleSettlementMark: (txKey: string, settled: boolean) => Promise<void>;
}

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  stay: "Stay",
  food: "Food & Drinks",
  transport: "Transport",
  activities: "Activities",
  shopping: "Shopping",
  other: "Other",
};

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  stay: "var(--chart-1)",
  food: "var(--chart-2)",
  transport: "var(--chart-3)",
  activities: "var(--chart-4)",
  shopping: "var(--chart-5)",
  other: "#8b5cf6",
};

function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortDay(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(parsed);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface CurrencyTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    payload?: {
      amountMinor?: number;
      paidMinor?: number;
      consumedMinor?: number;
      label?: string;
      dateLabel?: string;
      name?: string;
    };
  }>;
  label?: string;
  currency: string;
  mode: "category" | "day" | "member";
}

function ChartTooltip({
  active,
  payload,
  label,
  currency,
  mode,
}: CurrencyTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  if (mode === "category") {
    const item = payload[0];
    const minor = item.payload?.amountMinor ?? 0;
    return (
      <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
        <div className="font-medium">{item.name}</div>
        <div className="mt-0.5 font-mono font-semibold">
          {formatMoney(minor, currency)}
        </div>
      </div>
    );
  }

  if (mode === "day") {
    const item = payload[0];
    const minor = item.payload?.amountMinor ?? 0;
    return (
      <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
        <div className="font-medium">{item.payload?.dateLabel ?? label}</div>
        <div className="mt-0.5 font-mono font-semibold">
          {formatMoney(minor, currency)}
        </div>
      </div>
    );
  }

  const row = payload[0]?.payload;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1 font-medium">{row?.name ?? label}</div>
      <div className="space-y-0.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Paid:</span>
          <span className="font-mono font-semibold">
            {formatMoney(row?.paidMinor ?? 0, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Consumed:</span>
          <span className="font-mono font-semibold">
            {formatMoney(row?.consumedMinor ?? 0, currency)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SettlementPanel({
  trip,
  members,
  expenses,
  currentMember,
  onCloseTrip,
  onReopenTrip,
  onToggleSettlementMark,
}: SettlementPanelProps) {
  const isAdmin = currentMember?.role === "admin";
  const isClosed = trip.status === "closed";

  const [showPreviewWhenActive, setShowPreviewWhenActive] =
    React.useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = React.useState(false);
  const [qrTx, setQrTx] = React.useState<{
    fromName: string;
    toName: string;
    upiId: string;
    amountFormatted: string;
    upiUri: string;
  } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = React.useState(false);
  const [busyTxKey, setBusyTxKey] = React.useState<string | null>(null);

  const memberMap = React.useMemo(() => {
    const map = new Map<string, TripMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  const balances: MemberBalance[] = React.useMemo(
    () => computeMemberBalances(members, expenses),
    [members, expenses]
  );

  const analytics = React.useMemo(
    () => computeTripAnalytics(members, expenses),
    [members, expenses]
  );

  const transactions = React.useMemo(
    () => computeMinimizedSettlements(balances, trip.id, trip.baseCurrency),
    [balances, trip.id, trip.baseCurrency]
  );

  const settledKeysSet = React.useMemo(
    () => new Set(trip.settledTransactionKeys ?? []),
    [trip.settledTransactionKeys]
  );

  const settledCount = React.useMemo(() => {
    return transactions.filter((tx) =>
      settledKeysSet.has(`${tx.fromMemberId}->${tx.toMemberId}`)
    ).length;
  }, [transactions, settledKeysSet]);

  const categoryChartData = React.useMemo(() => {
    return analytics.byCategory.map((item) => ({
      name: CATEGORY_LABELS[item.category] ?? item.category,
      category: item.category,
      value: fromMinorUnits(item.amountMinor, trip.baseCurrency),
      amountMinor: item.amountMinor,
      color: CATEGORY_COLORS[item.category] ?? "var(--chart-1)",
    }));
  }, [analytics.byCategory, trip.baseCurrency]);

  const dayChartData = React.useMemo(() => {
    return analytics.byDay.map((item) => ({
      date: item.date,
      dateLabel: formatShortDay(item.date),
      amount: fromMinorUnits(item.amountMinor, trip.baseCurrency),
      amountMinor: item.amountMinor,
    }));
  }, [analytics.byDay, trip.baseCurrency]);

  const memberChartData = React.useMemo(() => {
    return balances.map((b) => ({
      name: b.name,
      paid: fromMinorUnits(b.paidMinor, trip.baseCurrency),
      consumed: fromMinorUnits(b.consumedMinor, trip.baseCurrency),
      paidMinor: b.paidMinor,
      consumedMinor: b.consumedMinor,
    }));
  }, [balances, trip.baseCurrency]);

  const showAnalysis = isClosed || showPreviewWhenActive;

  const handleCloseTripConfirm = async () => {
    setIsUpdatingStatus(true);
    try {
      await onCloseTrip();
      setConfirmCloseOpen(false);
      toast.success("Trip closed and final settlement generated.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to close trip."
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleReopenTrip = async () => {
    setIsUpdatingStatus(true);
    try {
      await onReopenTrip();
      toast.success("Trip reopened for new expenses.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to reopen trip."
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleToggleSettled = async (txKey: string, nextSettled: boolean) => {
    setBusyTxKey(txKey);
    try {
      await onToggleSettlementMark(txKey, nextSettled);
      toast.success(
        nextSettled ? "Marked as settled." : "Marked as unsettled."
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to update settlement status."
      );
    } finally {
      setBusyTxKey(null);
    }
  };

  const handleCopyWhatsApp = async () => {
    const lines: string[] = [
      `*${trip.name} — Trip Settlement Summary*`,
      `Status: ${isClosed ? "Closed" : "Active (Preview)"}`,
      `Total Trip Cost: ${formatMoney(analytics.totalMinor, trip.baseCurrency)}`,
      `Per-Person Avg: ${formatMoney(analytics.perPersonAvgMinor, trip.baseCurrency)}`,
      `Expenses: ${expenses.length}`,
      "",
      "*Minimized Settlement Plan:*",
    ];

    if (transactions.length === 0) {
      lines.push("Everyone is already settled up!");
    } else {
      for (const tx of transactions) {
        const fromName = memberMap.get(tx.fromMemberId)?.name ?? "Unknown";
        const toName = memberMap.get(tx.toMemberId)?.name ?? "Unknown";
        const txKey = `${tx.fromMemberId}->${tx.toMemberId}`;
        const settled = settledKeysSet.has(txKey);
        const amountStr = formatMoney(tx.amountMinor, tx.currency);
        lines.push(
          `${settled ? "[Settled] " : "• "}${fromName} -> ${toName}: ${amountStr}`
        );
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("WhatsApp summary copied to clipboard!");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const handleExportCsv = () => {
    const rows: string[] = [];

    rows.push("SECTION,TYPE,TITLE_OR_FROM,PAYER_OR_TO,CATEGORY,DATE,AMOUNT,CURRENCY,STATUS");

    for (const exp of expenses) {
      const payerName = memberMap.get(exp.paidByMemberId)?.name ?? exp.paidByMemberId;
      rows.push(
        [
          "EXPENSE",
          exp.splitType,
          exp.title,
          payerName,
          exp.category,
          exp.date,
          fromMinorUnits(exp.baseAmountMinor, trip.baseCurrency),
          trip.baseCurrency,
          exp.isFixedAdvance ? "Fixed Advance" : "Standard",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }

    rows.push("");
    rows.push("SECTION,FROM,TO,AMOUNT,CURRENCY,SETTLED");

    for (const tx of transactions) {
      const fromName = memberMap.get(tx.fromMemberId)?.name ?? tx.fromMemberId;
      const toName = memberMap.get(tx.toMemberId)?.name ?? tx.toMemberId;
      const txKey = `${tx.fromMemberId}->${tx.toMemberId}`;
      const settled = settledKeysSet.has(txKey);
      rows.push(
        [
          "SETTLEMENT",
          fromName,
          toName,
          fromMinorUnits(tx.amountMinor, tx.currency),
          tx.currency,
          settled ? "Yes" : "No",
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }

    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = trip.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    link.href = url;
    link.download = `${safeName || "trip"}-settlement.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("CSV exported.");
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Trip Status Banner */}
      <Card
        className={
          isClosed
            ? "border-emerald-500/30 bg-emerald-500/5"
            : "border-primary/20 bg-primary/5"
        }
      >
        <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={isClosed ? "default" : "secondary"}
                className={
                  isClosed
                    ? "bg-emerald-600 text-white hover:bg-emerald-600"
                    : ""
                }
              >
                {isClosed ? "Trip Closed • Final Settlement" : "Trip Active"}
              </Badge>
              {isClosed && transactions.length > 0 && (
                <Badge variant="outline">
                  {settledCount} / {transactions.length} Settled
                </Badge>
              )}
            </div>
            <h2 className="text-lg font-semibold tracking-tight">
              {isClosed
                ? "Final settlement & trip analytics are ready"
                : "Live balances are updating as expenses are added"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isClosed
                ? "All expenses are locked in. Mark transfers as settled as members pay each other back."
                : "Close the trip when everyone is done spending to lock expenses and generate the final settlement plan."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {!isClosed && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPreviewWhenActive((prev) => !prev)}
              >
                <BarChart3 className="mr-1.5 size-4" />
                {showPreviewWhenActive ? "Hide Preview" : "Preview Settlement"}
                {showPreviewWhenActive ? (
                  <ChevronUp className="ml-1.5 size-4" />
                ) : (
                  <ChevronDown className="ml-1.5 size-4" />
                )}
              </Button>
            )}

            {isAdmin && !isClosed && (
              <Button
                type="button"
                onClick={() => setConfirmCloseOpen(true)}
                disabled={isUpdatingStatus}
              >
                <Lock className="mr-1.5 size-4" />
                Close Trip & Generate Settlement
              </Button>
            )}

            {isAdmin && isClosed && (
              <Button
                type="button"
                variant="outline"
                onClick={handleReopenTrip}
                disabled={isUpdatingStatus}
              >
                <RotateCcw className="mr-1.5 size-4" />
                {isUpdatingStatus ? "Reopening..." : "Reopen Trip"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Live Running Net Balances (Always Visible) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="size-4 text-primary" />
            Live Running Net Balances
          </CardTitle>
          <CardDescription>
            Real-time paid, consumed, and net balance for every member in{" "}
            {trip.baseCurrency}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {balances.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No members in this trip yet.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {balances.map((b) => {
                const member = memberMap.get(b.memberId);
                const isCreditor = b.netMinor > 0;
                const isDebtor = b.netMinor < 0;

                return (
                  <div
                    key={b.memberId}
                    className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                          style={{
                            backgroundColor: member?.avatarColor || "#6366f1",
                          }}
                        >
                          {getInitials(b.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">
                            {b.name}
                            {currentMember?.id === b.memberId && (
                              <span className="ml-1.5 text-xs text-muted-foreground">
                                (You)
                              </span>
                            )}
                          </div>
                          {member && !member.isActive && (
                            <span className="text-[11px] text-muted-foreground">
                              Left trip
                            </span>
                          )}
                        </div>
                      </div>

                      {isCreditor && (
                        <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          +{formatMoney(b.netMinor, trip.baseCurrency)} owed to
                          them
                        </span>
                      )}
                      {isDebtor && (
                        <span className="shrink-0 text-xs font-semibold text-rose-600 dark:text-rose-400">
                          -{formatMoney(Math.abs(b.netMinor), trip.baseCurrency)}{" "}
                          owes
                        </span>
                      )}
                      {!isCreditor && !isDebtor && (
                        <span className="shrink-0 text-xs font-medium text-muted-foreground">
                          Settled
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t pt-2.5 text-xs">
                      <div>
                        <div className="text-muted-foreground">Paid</div>
                        <div className="font-mono font-medium">
                          {formatMoney(b.paidMinor, trip.baseCurrency)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-muted-foreground">Consumed</div>
                        <div className="font-mono font-medium">
                          {formatMoney(b.consumedMinor, trip.baseCurrency)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* End-of-Trip Analysis & Minimized Settlement */}
      {showAnalysis && (
        <div className="space-y-6">
          {/* Export & Share Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <h3 className="text-base font-semibold">
                {isClosed
                  ? "End-of-Trip Analysis & Minimized Settlement"
                  : "Settlement & Analytics Preview"}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyWhatsApp}
              >
                <Copy className="mr-1.5 size-3.5" />
                Copy WhatsApp Summary
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
              >
                <Download className="mr-1.5 size-3.5" />
                Export CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrint}
              >
                <Printer className="mr-1.5 size-3.5" />
                Print Report
              </Button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Total Trip Cost</span>
                  <Wallet className="size-4 text-muted-foreground" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl">
                  {formatMoney(analytics.totalMinor, trip.baseCurrency)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  Base currency: {trip.baseCurrency}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Per-Person Average</span>
                  <Users className="size-4 text-muted-foreground" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl">
                  {formatMoney(analytics.perPersonAvgMinor, trip.baseCurrency)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  Across {members.length}{" "}
                  {members.length === 1 ? "member" : "members"}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Total Expenses</span>
                  <Receipt className="size-4 text-muted-foreground" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl">
                  {expenses.length}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  {analytics.byCategory.length}{" "}
                  {analytics.byCategory.length === 1 ? "category" : "categories"}{" "}
                  used
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Minimized Transactions</span>
                  <TrendingUp className="size-4 text-muted-foreground" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl">
                  {transactions.length}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  {transactions.length === 0
                    ? "No transfers needed"
                    : `${settledCount} of ${transactions.length} settled`}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Minimized Settlement Plan */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Minimized Settlement Plan
              </CardTitle>
              <CardDescription>
                Simplified debt graph reducing all balances to the fewest
                possible transfers.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {transactions.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-8 text-center">
                  <CheckCircle2 className="size-8 text-emerald-500" />
                  <p className="text-sm font-medium">
                    Everyone is all settled up!
                  </p>
                  <p className="text-xs text-muted-foreground">
                    No transfers are required for the current expenses.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {transactions.map((tx) => {
                    const fromMember = memberMap.get(tx.fromMemberId);
                    const toMember = memberMap.get(tx.toMemberId);
                    const txKey = `${tx.fromMemberId}->${tx.toMemberId}`;
                    const isSettled = settledKeysSet.has(txKey);
                    const isBusy = busyTxKey === txKey;

                    return (
                      <div
                        key={tx.id}
                        className={`flex flex-col gap-3 rounded-lg border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                          isSettled
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "bg-card"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-2">
                            <div
                              className="flex size-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                              style={{
                                backgroundColor:
                                  fromMember?.avatarColor || "#ef4444",
                              }}
                            >
                              {getInitials(fromMember?.name ?? "?")}
                            </div>
                            <span
                              className={`text-sm font-medium ${
                                isSettled ? "line-through opacity-70" : ""
                              }`}
                            >
                              {fromMember?.name ?? "Unknown"}
                            </span>
                          </div>

                          <ArrowRight className="size-4 text-muted-foreground" />

                          <div className="flex items-center gap-2">
                            <div
                              className="flex size-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                              style={{
                                backgroundColor:
                                  toMember?.avatarColor || "#10b981",
                              }}
                            >
                              {getInitials(toMember?.name ?? "?")}
                            </div>
                            <span
                              className={`text-sm font-medium ${
                                isSettled ? "line-through opacity-70" : ""
                              }`}
                            >
                              {toMember?.name ?? "Unknown"}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                          <span
                            className={`font-mono text-base font-semibold ${
                              isSettled
                                ? "text-emerald-600 line-through opacity-75 dark:text-emerald-400"
                                : ""
                            }`}
                          >
                            {formatMoney(tx.amountMinor, tx.currency)}
                          </span>

                          {!isSettled && toMember?.upiId && (() => {
                            const amountMajor = fromMinorUnits(
                              tx.amountMinor,
                              tx.currency
                            ).toFixed(2);
                            const upiUri = `upi://pay?pa=${encodeURIComponent(
                              toMember.upiId
                            )}&pn=${encodeURIComponent(
                              toMember.name
                            )}&am=${amountMajor}&cu=${encodeURIComponent(
                              tx.currency
                            )}&tn=${encodeURIComponent(
                              `TripSplit: ${trip.name}`
                            )}`;
                            return (
                              <div className="flex items-center gap-1.5 print:hidden">
                                <Button
                                  asChild
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2.5 text-xs"
                                >
                                  <a href={upiUri}>
                                    <Smartphone className="mr-1 size-3" />
                                    Pay UPI
                                  </a>
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={() =>
                                    setQrTx({
                                      fromName: fromMember?.name ?? "Member",
                                      toName: toMember.name,
                                      upiId: toMember.upiId!,
                                      amountFormatted: formatMoney(
                                        tx.amountMinor,
                                        tx.currency
                                      ),
                                      upiUri,
                                    })
                                  }
                                  aria-label={`Show UPI QR for ${toMember.name}`}
                                >
                                  <QrCode className="mr-1 size-3" />
                                  QR
                                </Button>
                              </div>
                            );
                          })()}

                          <label className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent print:hidden">
                            <Checkbox
                              checked={isSettled}
                              disabled={isBusy}
                              onCheckedChange={(checked) =>
                                handleToggleSettled(txKey, checked === true)
                              }
                            />
                            <span>
                              {isSettled ? "Settled" : "Mark as Settled"}
                            </span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Charts Grid */}
          {expenses.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* 1. Category-wise Breakdown */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Category-wise Breakdown
                  </CardTitle>
                  <CardDescription>
                    Share of total trip spending by category.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={95}
                          paddingAngle={3}
                        >
                          {categoryChartData.map((entry) => (
                            <Cell key={entry.category} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          content={
                            <ChartTooltip
                              currency={trip.baseCurrency}
                              mode="category"
                            />
                          }
                        />
                        <Legend
                          verticalAlign="bottom"
                          height={36}
                          formatter={(value) => (
                            <span className="text-xs text-foreground">
                              {value}
                            </span>
                          )}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              {/* 2. Day-wise Spending Trend */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Day-wise Spending Trend
                  </CardTitle>
                  <CardDescription>
                    Daily total expenditure across the trip timeline.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={dayChartData}
                        margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="tripDaySpendGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="var(--chart-1)"
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="95%"
                              stopColor="var(--chart-1)"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                        />
                        <XAxis
                          dataKey="dateLabel"
                          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                          axisLine={{ stroke: "var(--border)" }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                          width={56}
                        />
                        <Tooltip
                          content={
                            <ChartTooltip
                              currency={trip.baseCurrency}
                              mode="day"
                            />
                          }
                        />
                        <Area
                          type="monotone"
                          dataKey="amount"
                          stroke="var(--chart-1)"
                          strokeWidth={2}
                          fill="url(#tripDaySpendGradient)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* 3. Who Paid vs. Actually Consumed */}
          {balances.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Who Paid vs. Actually Consumed
                </CardTitle>
                <CardDescription>
                  Comparison of total out-of-pocket payments against actual
                  consumed share per member.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {expenses.length > 0 && (
                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={memberChartData}
                        margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                          axisLine={{ stroke: "var(--border)" }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                          width={56}
                        />
                        <Tooltip
                          content={
                            <ChartTooltip
                              currency={trip.baseCurrency}
                              mode="member"
                            />
                          }
                        />
                        <Legend
                          formatter={(value) => (
                            <span className="text-xs text-foreground">
                              {value}
                            </span>
                          )}
                        />
                        <Bar
                          dataKey="paid"
                          name="Paid"
                          fill="var(--chart-2)"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="consumed"
                          name="Consumed"
                          fill="var(--chart-4)"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <Separator />

                {/* Summary Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="pb-2 font-medium">Member</th>
                        <th className="pb-2 text-right font-medium">Paid</th>
                        <th className="pb-2 text-right font-medium">
                          Consumed
                        </th>
                        <th className="pb-2 text-right font-medium">
                          Net Balance
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {balances.map((b) => (
                        <tr key={b.memberId}>
                          <td className="py-2.5 font-medium">{b.name}</td>
                          <td className="py-2.5 text-right font-mono">
                            {formatMoney(b.paidMinor, trip.baseCurrency)}
                          </td>
                          <td className="py-2.5 text-right font-mono">
                            {formatMoney(b.consumedMinor, trip.baseCurrency)}
                          </td>
                          <td
                            className={`py-2.5 text-right font-mono font-semibold ${
                              b.netMinor > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : b.netMinor < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {b.netMinor > 0
                              ? `+${formatMoney(b.netMinor, trip.baseCurrency)}`
                              : b.netMinor < 0
                                ? `-${formatMoney(Math.abs(b.netMinor), trip.baseCurrency)}`
                                : "Settled"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* UPI QR Code Dialog */}
      <Dialog open={qrTx !== null} onOpenChange={(o) => !o && setQrTx(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="size-4 text-primary" />
              Scan to Pay {qrTx?.toName}
            </DialogTitle>
            <DialogDescription>
              {qrTx?.fromName} → {qrTx?.toName} •{" "}
              <span className="font-mono font-semibold text-foreground">
                {qrTx?.amountFormatted}
              </span>
            </DialogDescription>
          </DialogHeader>
          {qrTx &&
            (() => {
              const matrix = generateQrMatrix(qrTx.upiUri);
              const size = matrix.length;
              return (
                <div className="flex flex-col items-center gap-4 py-2">
                  <div className="rounded-xl border bg-white p-4 shadow-sm">
                    <svg
                      viewBox={`0 0 ${size} ${size}`}
                      className="size-48"
                      shapeRendering="crispEdges"
                      role="img"
                      aria-label={`UPI QR code for ${qrTx.upiId}`}
                    >
                      <rect width={size} height={size} fill="#ffffff" />
                      {matrix.map((row, r) =>
                        row.map((cell, c) =>
                          cell ? (
                            <rect
                              key={`${r}-${c}`}
                              x={c}
                              y={r}
                              width={1}
                              height={1}
                              fill="#000000"
                            />
                          ) : null
                        )
                      )}
                    </svg>
                  </div>
                  <div className="flex w-full items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                    <span className="truncate font-mono">{qrTx.upiId}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={async () => {
                        await navigator.clipboard.writeText(qrTx.upiId);
                        toast.success("UPI ID copied");
                      }}
                    >
                      <Copy className="mr-1 size-3" />
                      Copy
                    </Button>
                  </div>
                </div>
              );
            })()}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setQrTx(null)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close Trip Confirmation Dialog */}
      <Dialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close Trip & Generate Settlement?</DialogTitle>
            <DialogDescription>
              Closing <strong>{trip.name}</strong> will lock the trip status as
              closed and present the final minimized settlement plan to all
              members. You can reopen the trip later if more expenses come up.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmCloseOpen(false)}
              disabled={isUpdatingStatus}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleCloseTripConfirm}
              disabled={isUpdatingStatus}
            >
              {isUpdatingStatus ? "Closing..." : "Confirm & Close Trip"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
