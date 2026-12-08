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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatMoney, fromMinorUnits } from "@/lib/finance/currency";
import type { MemberBalance, TripAnalytics } from "@/lib/finance/settlement-engine";
import type { ExpenseCategory } from "@/types/trip";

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

function formatShortDay(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(parsed);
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

interface SettlementChartsProps {
  baseCurrency: string;
  hasExpenses: boolean;
  analytics: TripAnalytics;
  balances: MemberBalance[];
}

export function SettlementCharts({
  baseCurrency,
  hasExpenses,
  analytics,
  balances,
}: SettlementChartsProps) {
  const categoryChartData = React.useMemo(() => {
    return analytics.byCategory.map((item) => ({
      name: CATEGORY_LABELS[item.category] ?? item.category,
      category: item.category,
      value: fromMinorUnits(item.amountMinor, baseCurrency),
      amountMinor: item.amountMinor,
      color: CATEGORY_COLORS[item.category] ?? "var(--chart-1)",
    }));
  }, [analytics.byCategory, baseCurrency]);

  const dayChartData = React.useMemo(() => {
    return analytics.byDay.map((item) => ({
      date: item.date,
      dateLabel: formatShortDay(item.date),
      amount: fromMinorUnits(item.amountMinor, baseCurrency),
      amountMinor: item.amountMinor,
    }));
  }, [analytics.byDay, baseCurrency]);

  const memberChartData = React.useMemo(() => {
    return balances.map((b) => ({
      name: b.name,
      paid: fromMinorUnits(b.paidMinor, baseCurrency),
      consumed: fromMinorUnits(b.consumedMinor, baseCurrency),
      paidMinor: b.paidMinor,
      consumedMinor: b.consumedMinor,
    }));
  }, [balances, baseCurrency]);

  return (
    <>
      {hasExpenses && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* 1. Category-wise Breakdown */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Category-wise Breakdown</CardTitle>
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
                        <ChartTooltip currency={baseCurrency} mode="category" />
                      }
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={36}
                      formatter={(value) => (
                        <span className="text-xs text-foreground">{value}</span>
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
              <CardTitle className="text-base">Day-wise Spending Trend</CardTitle>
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
                        <ChartTooltip currency={baseCurrency} mode="day" />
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
              Comparison of total out-of-pocket payments against actual consumed
              share per member.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {hasExpenses && (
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
                        <ChartTooltip currency={baseCurrency} mode="member" />
                      }
                    />
                    <Legend
                      formatter={(value) => (
                        <span className="text-xs text-foreground">{value}</span>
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

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="pb-2 font-medium">Member</th>
                    <th className="pb-2 text-right font-medium">Paid</th>
                    <th className="pb-2 text-right font-medium">Consumed</th>
                    <th className="pb-2 text-right font-medium">Net Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {balances.map((b) => (
                    <tr key={b.memberId}>
                      <td className="py-2.5 font-medium">{b.name}</td>
                      <td className="py-2.5 text-right font-mono">
                        {formatMoney(b.paidMinor, baseCurrency)}
                      </td>
                      <td className="py-2.5 text-right font-mono">
                        {formatMoney(b.consumedMinor, baseCurrency)}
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
                          ? `+${formatMoney(b.netMinor, baseCurrency)}`
                          : b.netMinor < 0
                            ? `-${formatMoney(Math.abs(b.netMinor), baseCurrency)}`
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
    </>
  );
}
