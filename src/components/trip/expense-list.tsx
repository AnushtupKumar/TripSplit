'use client';

import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  Calendar,
  Car,
  Compass,
  Lock,
  MapPin,
  Package,
  Pencil,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
  Expense,
  ExpenseCategory,
  RouteStop,
  Trip,
  TripMember,
} from '@/types/trip';
import { formatMoney } from '@/lib/finance/currency';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export interface ExpenseListProps {
  trip: Trip;
  members: TripMember[];
  stops?: RouteStop[];
  expenses: Expense[];
  currentMember: TripMember | null;
  onOpenAdd: () => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

const CATEGORY_META: Record<
  ExpenseCategory,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    colorClass: string;
  }
> = {
  stay: {
    label: 'Stay',
    icon: BedDouble,
    colorClass:
      'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
  },
  food: {
    label: 'Food',
    icon: Utensils,
    colorClass:
      'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20',
  },
  transport: {
    label: 'Transport',
    icon: Car,
    colorClass:
      'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20',
  },
  activities: {
    label: 'Activities',
    icon: Compass,
    colorClass:
      'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  },
  shopping: {
    label: 'Shopping',
    icon: ShoppingBag,
    colorClass:
      'bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20',
  },
  other: {
    label: 'Other',
    icon: Package,
    colorClass:
      'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
  },
};

const CATEGORY_FILTER_LIST: { value: 'all' | ExpenseCategory; label: string }[] =
  [
    { value: 'all', label: 'All' },
    { value: 'stay', label: 'Stay' },
    { value: 'food', label: 'Food' },
    { value: 'transport', label: 'Transport' },
    { value: 'activities', label: 'Activities' },
    { value: 'shopping', label: 'Shopping' },
    { value: 'other', label: 'Other' },
  ];

function formatExpenseDate(dateStr: string): string {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

export function ExpenseList({
  trip,
  members,
  stops = [],
  expenses,
  currentMember,
  onOpenAdd,
  onEditExpense,
  onDeleteExpense,
}: ExpenseListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    'all' | ExpenseCategory
  >('all');
  const [fixedOnly, setFixedOnly] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, TripMember>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  const stopMap = useMemo(() => {
    const map = new Map<string, RouteStop>();
    for (const s of stops) {
      map.set(s.id, s);
    }
    return map;
  }, [stops]);

  const sortedAndFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...expenses]
      .sort((a, b) => {
        const timeDiff =
          new Date(b.date).getTime() - new Date(a.date).getTime();
        if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .filter((exp) => {
        if (selectedCategory !== 'all' && exp.category !== selectedCategory) {
          return false;
        }
        if (fixedOnly && !exp.isFixedAdvance) {
          return false;
        }
        if (q) {
          const payerName =
            memberMap.get(exp.paidByMemberId)?.name.toLowerCase() ?? '';
          const titleMatch = exp.title.toLowerCase().includes(q);
          const descMatch = exp.description?.toLowerCase().includes(q) ?? false;
          const payerMatch = payerName.includes(q);
          if (!titleMatch && !descMatch && !payerMatch) return false;
        }
        return true;
      });
  }, [expenses, selectedCategory, fixedOnly, searchQuery, memberMap]);

  const totalFilteredBaseMinor = useMemo(
    () => sortedAndFiltered.reduce((sum, e) => sum + e.baseAmountMinor, 0),
    [sortedAndFiltered]
  );

  const handleDelete = async (expenseId: string) => {
    setDeletingId(expenseId);
    try {
      await onDeleteExpense(expenseId);
      toast.success('Expense deleted');
      setConfirmDeleteId(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to delete expense';
      toast.error(msg);
    } finally {
      setDeletingId(null);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' || selectedCategory !== 'all' || fixedOnly;

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setFixedOnly(false);
  };

  if (expenses.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-14 px-6 text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Receipt className="size-7" />
          </div>
          <h3 className="text-lg font-semibold">No expenses yet</h3>
          <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
            Log your first hotel, meal, transport, or activity. Late-joiner and
            early-leaver fairness is handled automatically.
          </p>
          <Button onClick={onOpenAdd} className="mt-5">
            <Plus className="mr-1.5 size-4" />
            Add First Expense
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search + Add + Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search expenses by title or payer..."
            className="pl-9 pr-9"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFixedOnly((prev) => !prev)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors',
              fixedOnly
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Lock className="size-3.5" />
            Fixed / Advance only
          </button>

          <Button onClick={onOpenAdd} size="sm" className="h-9 shrink-0">
            <Plus className="mr-1.5 size-4" />
            Add Expense
          </Button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_FILTER_LIST.map((cat) => {
            const active = selectedCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => setSelectedCategory(cat.value)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <span className="text-xs text-muted-foreground tabular-nums">
          {sortedAndFiltered.length} expense
          {sortedAndFiltered.length === 1 ? '' : 's'} ·{' '}
          <span className="font-semibold text-foreground">
            {formatMoney(totalFilteredBaseMinor, trip.baseCurrency)}
          </span>
        </span>
      </div>

      {/* Filtered Empty State */}
      {sortedAndFiltered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-10 px-6 text-center">
            <p className="text-sm font-medium">
              No expenses match your current filters.
            </p>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearFilters}
                className="mt-3"
              >
                Clear filters
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {sortedAndFiltered.map((expense) => {
            const catMeta = CATEGORY_META[expense.category] ?? CATEGORY_META.other;
            const CatIcon = catMeta.icon;
            const payer = memberMap.get(expense.paidByMemberId);
            const splitEntries = Object.entries(expense.splits);
            const isConfirmingDelete = confirmDeleteId === expense.id;
            const isDeleting = deletingId === expense.id;
            const showConverted = expense.currency !== trip.baseCurrency;

            return (
              <Card
                key={expense.id}
                className="overflow-hidden transition-shadow hover:shadow-sm"
              >
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    {/* Left: Category Icon + Title + Meta */}
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={cn(
                          'flex size-10 shrink-0 items-center justify-center rounded-lg border',
                          catMeta.colorClass
                        )}
                      >
                        <CatIcon className="size-5" />
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-sm sm:text-base truncate">
                            {expense.title}
                          </h4>
                          {expense.isFixedAdvance && (
                            <Badge
                              variant="outline"
                              className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] px-1.5 py-0"
                            >
                              <Lock className="mr-1 size-2.5" />
                              Fixed/Advance
                            </Badge>
                          )}
                          <Badge
                            variant="secondary"
                            className="text-[10px] px-1.5 py-0 capitalize"
                          >
                            {expense.splitType}
                          </Badge>
                        </div>

                        {expense.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {expense.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="size-3" />
                            {formatExpenseDate(expense.date)}
                          </span>
                          {expense.stopId && stopMap.has(expense.stopId) && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                              <MapPin className="size-3 text-primary" />
                              {stopMap.get(expense.stopId)?.name}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5">
                            <span>Paid by</span>
                            {payer ? (
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <span
                                  className="inline-block size-2 rounded-full"
                                  style={{ backgroundColor: payer.avatarColor }}
                                />
                                {payer.name}
                                {payer.id === currentMember?.id ? ' (You)' : ''}
                              </span>
                            ) : (
                              <span className="font-medium text-foreground">
                                Unknown
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Amount + Edit/Delete */}
                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-2">
                      <div className="text-left sm:text-right">
                        <div className="text-base font-bold tabular-nums sm:text-lg">
                          {formatMoney(expense.amountMinor, expense.currency)}
                        </div>
                        {showConverted && (
                          <div className="text-xs text-muted-foreground tabular-nums">
                            ≈{' '}
                            {formatMoney(
                              expense.baseAmountMinor,
                              trip.baseCurrency
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => onEditExpense(expense)}
                          aria-label={`Edit ${expense.title}`}
                        >
                          <Pencil className="size-3.5" />
                        </Button>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={isDeleting}
                              onClick={() => handleDelete(expense.id)}
                            >
                              {isDeleting ? '...' : 'Confirm'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            onClick={() => setConfirmDeleteId(expense.id)}
                            aria-label={`Delete ${expense.title}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Participant Chips with Exact Share */}
                  {splitEntries.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-2.5">
                      {splitEntries.map(([memberId, shareMinor]) => {
                        const m = memberMap.get(memberId);
                        const name = m?.name ?? 'Member';
                        const color = m?.avatarColor ?? '#64748b';
                        return (
                          <span
                            key={memberId}
                            className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-0.5 text-[11px]"
                          >
                            <span
                              className="inline-block size-2 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            <span className="font-medium text-foreground">
                              {name}
                            </span>
                            <span className="text-muted-foreground tabular-nums">
                              {formatMoney(shareMinor, trip.baseCurrency)}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
