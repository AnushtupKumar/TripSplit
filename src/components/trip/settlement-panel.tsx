"use client";

import * as React from "react";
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
import {
  computeMemberBalances,
  computeMinimizedSettlements,
  computeTripAnalytics,
  type MemberBalance,
} from "@/lib/finance/settlement-engine";
import { formatMoney, fromMinorUnits } from "@/lib/finance/currency";
import { getInitials } from "@/lib/format";
import { SettlementCharts } from "@/components/trip/settlement-charts";
import { UpiQrDialog, type UpiQrTarget } from "@/components/trip/upi-qr-dialog";
import type {
  Expense,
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

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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
  const [qrTx, setQrTx] = React.useState<UpiQrTarget | null>(null);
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

          {/* Charts & Member Breakdown */}
          <SettlementCharts
            baseCurrency={trip.baseCurrency}
            hasExpenses={expenses.length > 0}
            analytics={analytics}
            balances={balances}
          />
        </div>
      )}

      <UpiQrDialog qrTx={qrTx} onClose={() => setQrTx(null)} />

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
