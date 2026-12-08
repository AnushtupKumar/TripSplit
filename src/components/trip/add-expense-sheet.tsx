'use client';

import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  Car,
  CheckCircle2,
  Compass,
  Lock,
  Package,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Utensils,
  AlertCircle,
  MapPin,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
  Expense,
  ExpenseCategory,
  RouteStop,
  SplitType,
  Trip,
  TripMember,
} from '@/types/trip';
import {
  SUPPORTED_CURRENCY_LIST,
  convertToBaseMinor,
  formatMoney,
  fromMinorUnits,
  getCurrencyInfo,
  toMinorUnits,
} from '@/lib/finance/currency';
import {
  computeEqualSplit,
  getEligibleMembersForExpense,
  normalizeDateDay,
  validateExactSplit,
} from '@/lib/finance/split-engine';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

export interface AddExpenseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: Trip;
  members: TripMember[];
  stops?: RouteStop[];
  defaultStopId?: string | null;
  currentMember: TripMember | null;
  editingExpense?: Expense | null;
  onSave: (
    data: Omit<Expense, 'id' | 'tripId' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => Promise<void>;
}

const EXPENSE_PRESETS: {
  label: string;
  title: string;
  category: ExpenseCategory;
  isFixedAdvance: boolean;
}[] = [
  { label: '🍽️ Dinner', title: 'Group Dinner', category: 'food', isFixedAdvance: false },
  { label: '🚕 Cab / Auto', title: 'Local Cab Ride', category: 'transport', isFixedAdvance: false },
  { label: '🏨 Hotel Stay', title: 'Hotel Booking', category: 'stay', isFixedAdvance: true },
  { label: '🎟️ Tickets', title: 'Entry Tickets', category: 'activities', isFixedAdvance: false },
  { label: '☕ Tea / Snacks', title: 'Tea & Snacks', category: 'food', isFixedAdvance: false },
];

const CATEGORY_OPTIONS: {
  value: ExpenseCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'stay', label: 'Stay', icon: BedDouble },
  { value: 'food', label: 'Food', icon: Utensils },
  { value: 'transport', label: 'Transport', icon: Car },
  { value: 'activities', label: 'Activities', icon: Compass },
  { value: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { value: 'other', label: 'Other', icon: Package },
];

function toDateTimeLocalValue(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    const offsetMs = now.getTimezoneOffset() * 60_000;
    return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
  }
  const offsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
}

function safeNormalizeDay(dateInput: string): string | null {
  try {
    return normalizeDateDay(dateInput);
  } catch {
    return null;
  }
}

export function AddExpenseSheet({
  open,
  onOpenChange,
  trip,
  members,
  stops = [],
  defaultStopId = null,
  currentMember,
  editingExpense,
  onSave,
}: AddExpenseSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-[calc(100%-1rem)] overflow-y-auto p-4 sm:max-w-xl sm:p-6">
        {open && (
          <AddExpenseForm
            key={`${editingExpense?.id ?? 'new'}-${defaultStopId ?? 'none'}`}
            onOpenChange={onOpenChange}
            trip={trip}
            members={members}
            stops={stops}
            defaultStopId={defaultStopId}
            currentMember={currentMember}
            editingExpense={editingExpense}
            onSave={onSave}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddExpenseForm({
  onOpenChange,
  trip,
  members,
  stops = [],
  defaultStopId = null,
  currentMember,
  editingExpense,
  onSave,
}: Omit<AddExpenseSheetProps, 'open'>) {
  const [title, setTitle] = useState(() => editingExpense?.title ?? '');
  const description = editingExpense?.description ?? '';
  const [currency, setCurrency] = useState(
    () => editingExpense?.currency ?? trip.baseCurrency ?? 'INR'
  );
  const [amountInput, setAmountInput] = useState(() =>
    editingExpense
      ? String(fromMinorUnits(editingExpense.amountMinor, editingExpense.currency))
      : ''
  );
  const [customRateInput, setCustomRateInput] = useState(() =>
    editingExpense ? String(editingExpense.exchangeRateToBase || 1) : '1'
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    () => editingExpense?.category ?? 'food'
  );
  const [dateInput, setDateInput] = useState(() =>
    editingExpense
      ? toDateTimeLocalValue(editingExpense.date)
      : toDateTimeLocalValue(new Date().toISOString())
  );
  const [paidByMemberId, setPaidByMemberId] = useState(
    () =>
      editingExpense?.paidByMemberId ??
      currentMember?.id ??
      members[0]?.id ??
      ''
  );
  const [isFixedAdvance, setIsFixedAdvance] = useState(
    () => editingExpense?.isFixedAdvance ?? false
  );
  const [stopId, setStopId] = useState<string>(
    () => editingExpense?.stopId ?? defaultStopId ?? ''
  );
  const [splitType, setSplitType] = useState<SplitType>(
    () => editingExpense?.splitType ?? 'equal'
  );
  const [adminOverrideIncludedIds, setAdminOverrideIncludedIds] = useState<
    string[]
  >(() => editingExpense?.adminOverrideIncludedIds ?? []);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() => {
    if (editingExpense) {
      return Object.keys(editingExpense.splits);
    }
    const nowLocal = toDateTimeLocalValue(new Date().toISOString());
    return getEligibleMembersForExpense(members, nowLocal, []).map((m) => m.id);
  });
  const [exactAmountInputs, setExactAmountInputs] = useState<
    Record<string, string>
  >(() => {
    if (!editingExpense) return {};
    const exactMap: Record<string, string> = {};
    for (const m of members) {
      const minor = editingExpense.splits[m.id];
      exactMap[m.id] =
        minor !== undefined
          ? String(fromMinorUnits(minor, trip.baseCurrency))
          : '';
    }
    return exactMap;
  });
  const [isSaving, setIsSaving] = useState(false);

  const isAdmin = currentMember?.role === 'admin';
  const baseCurrencyInfo = getCurrencyInfo(trip.baseCurrency);
  const selectedCurrencyInfo = getCurrencyInfo(currency);

  // Update default exchange rate when currency changes (for non-matching currency)
  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency);
    if (nextCurrency === trip.baseCurrency) {
      setCustomRateInput('1');
    } else {
      const { rate } = convertToBaseMinor(
        toMinorUnits(1, nextCurrency),
        nextCurrency,
        trip.baseCurrency
      );
      setCustomRateInput(String(rate));
    }
  };

  // Compute naturally eligible members (ignoring admin overrides)
  const naturalEligibleIds = useMemo(() => {
    const expenseDay = safeNormalizeDay(dateInput);
    if (!expenseDay) return new Set(members.map((m) => m.id));
    try {
      return new Set(
        getEligibleMembersForExpense(members, expenseDay, []).map((m) => m.id)
      );
    } catch {
      return new Set(members.map((m) => m.id));
    }
  }, [members, dateInput]);

  // Compute effective eligible members (with admin overrides)
  const eligibleIds = useMemo(() => {
    const expenseDay = safeNormalizeDay(dateInput);
    if (!expenseDay) return new Set(members.map((m) => m.id));
    try {
      return new Set(
        getEligibleMembersForExpense(
          members,
          expenseDay,
          adminOverrideIncludedIds
        ).map((m) => m.id)
      );
    } catch {
      return new Set(members.map((m) => m.id));
    }
  }, [members, dateInput, adminOverrideIncludedIds]);

  // Handle date change: automatically update pre-selected members for new expenses,
  // and ensure ineligible non-overridden members are deselected
  const handleDateChange = (nextDate: string) => {
    setDateInput(nextDate);
    const day = safeNormalizeDay(nextDate);
    if (!day) return;

    try {
      const nextEligible = getEligibleMembersForExpense(
        members,
        day,
        adminOverrideIncludedIds
      ).map((m) => m.id);

      if (!editingExpense) {
        setSelectedMemberIds(nextEligible);
      } else {
        const nextSet = new Set(nextEligible);
        setSelectedMemberIds((prev) => prev.filter((id) => nextSet.has(id)));
      }
    } catch {
      // Ignore partial/invalid date input while typing
    }
  };

  // Toggle admin override for an ineligible member
  const handleToggleAdminOverride = (memberId: string, include: boolean) => {
    if (!isAdmin) return;
    if (include) {
      setAdminOverrideIncludedIds((prev) =>
        prev.includes(memberId) ? prev : [...prev, memberId]
      );
      setSelectedMemberIds((prev) =>
        prev.includes(memberId) ? prev : [...prev, memberId]
      );
    } else {
      setAdminOverrideIncludedIds((prev) => prev.filter((id) => id !== memberId));
      setSelectedMemberIds((prev) => prev.filter((id) => id !== memberId));
    }
  };

  const handleToggleMemberSelection = (memberId: string, checked: boolean) => {
    if (!eligibleIds.has(memberId)) return;
    setSelectedMemberIds((prev) =>
      checked
        ? prev.includes(memberId)
          ? prev
          : [...prev, memberId]
        : prev.filter((id) => id !== memberId)
    );
  };

  // Parse amount & currency conversion
  const { amountMinor, exchangeRateToBase, baseAmountMinor, amountValid } =
    useMemo(() => {
      const parsed = Number.parseFloat(amountInput);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return {
          amountMinor: 0,
          exchangeRateToBase: 1,
          baseAmountMinor: 0,
          amountValid: false,
        };
      }

      const minor = toMinorUnits(parsed, currency);
      if (minor <= 0) {
        return {
          amountMinor: 0,
          exchangeRateToBase: 1,
          baseAmountMinor: 0,
          amountValid: false,
        };
      }

      if (currency === trip.baseCurrency) {
        return {
          amountMinor: minor,
          exchangeRateToBase: 1,
          baseAmountMinor: minor,
          amountValid: true,
        };
      }

      const parsedRate = Number.parseFloat(customRateInput);
      const customRate =
        Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : undefined;

      try {
        const converted = convertToBaseMinor(
          minor,
          currency,
          trip.baseCurrency,
          customRate
        );
        return {
          amountMinor: minor,
          exchangeRateToBase: converted.rate,
          baseAmountMinor: converted.baseAmountMinor,
          amountValid: converted.baseAmountMinor > 0,
        };
      } catch {
        return {
          amountMinor: minor,
          exchangeRateToBase: 1,
          baseAmountMinor: 0,
          amountValid: false,
        };
      }
    }, [amountInput, currency, customRateInput, trip.baseCurrency]);

  // Equal split preview
  const equalSplits = useMemo(() => {
    if (!amountValid || selectedMemberIds.length === 0) return {};
    return computeEqualSplit(baseAmountMinor, selectedMemberIds);
  }, [amountValid, baseAmountMinor, selectedMemberIds]);

  // Exact split parsing & validation
  const { exactSplitsMinor, exactValidation } = useMemo(() => {
    const map: Record<string, number> = {};
    for (const memberId of selectedMemberIds) {
      const raw = exactAmountInputs[memberId] ?? '';
      const parsed = Number.parseFloat(raw);
      if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
        map[memberId] = 0;
      } else {
        map[memberId] = toMinorUnits(parsed, trip.baseCurrency);
      }
    }

    const validation = validateExactSplit(baseAmountMinor, map);
    return { exactSplitsMinor: map, exactValidation: validation };
  }, [selectedMemberIds, exactAmountInputs, baseAmountMinor, trip.baseCurrency]);

  const handleFillExactEqually = () => {
    if (!amountValid || selectedMemberIds.length === 0) return;
    const equal = computeEqualSplit(baseAmountMinor, selectedMemberIds);
    const nextInputs: Record<string, string> = { ...exactAmountInputs };
    for (const id of selectedMemberIds) {
      nextInputs[id] = String(fromMinorUnits(equal[id] ?? 0, trip.baseCurrency));
    }
    setExactAmountInputs(nextInputs);
  };

  const canSubmit = useMemo(() => {
    if (isSaving) return false;
    if (!title.trim()) return false;
    if (!amountValid || baseAmountMinor <= 0) return false;
    if (!paidByMemberId) return false;
    if (selectedMemberIds.length === 0) return false;
    if (splitType === 'exact' && !exactValidation.valid) return false;
    return true;
  }, [
    isSaving,
    title,
    amountValid,
    baseAmountMinor,
    paidByMemberId,
    selectedMemberIds.length,
    splitType,
    exactValidation.valid,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const finalSplits =
      splitType === 'equal' ? equalSplits : exactSplitsMinor;

    const parsedDate = new Date(dateInput);
    const isoDate = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const activeOverrides = adminOverrideIncludedIds.filter((id) =>
      selectedMemberIds.includes(id)
    );

    setIsSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          description: description.trim() || undefined,
          amountMinor,
          currency,
          exchangeRateToBase,
          baseAmountMinor,
          category,
          date: isoDate,
          paidByMemberId,
          splitType,
          splits: finalSplits,
          isFixedAdvance,
          stopId: stopId || null,
          adminOverrideIncludedIds:
            activeOverrides.length > 0 ? activeOverrides : undefined,
        },
        editingExpense?.id
      );
      toast.success(
        editingExpense ? 'Expense updated' : 'Expense added to trip'
      );
      onOpenChange(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save expense';
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const expenseDay = safeNormalizeDay(dateInput);

  const getIneligibleReason = (member: TripMember): string => {
    if (!expenseDay) return 'Not eligible';
    const joinedDay = safeNormalizeDay(member.joinedAt);
    if (joinedDay && joinedDay > expenseDay) {
      return 'Joined later';
    }
    if (member.leftAt !== null) {
      const leftDay = safeNormalizeDay(member.leftAt);
      if (leftDay && leftDay < expenseDay) {
        return 'Left earlier';
      }
    }
    return 'Not eligible';
  };

  return (
    <>
      <DialogHeader>
          <DialogTitle>
            {editingExpense ? 'Edit Expense' : 'Add Expense'}
          </DialogTitle>
          <DialogDescription>
            Quick-entry with automatic late-joiner fairness and exact rounding.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1-Tap Quick Presets */}
          {!editingExpense && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Quick Presets</Label>
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTitle(preset.title);
                      setCategory(preset.category);
                      setIsFixedAdvance(preset.isFixedAdvance);
                    }}
                    className="inline-flex items-center rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="expense-title">Title</Label>
            <Input
              id="expense-title"
              placeholder="e.g. Heritage Hotel Stay, Group Dinner"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>

          {/* Amount + Currency */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <div className="space-y-1.5 sm:col-span-3">
              <Label htmlFor="expense-amount">
                Amount ({selectedCurrencyInfo.symbol})
              </Label>
              <Input
                id="expense-amount"
                type="number"
                inputMode="decimal"
                step={selectedCurrencyInfo.minorDecimals === 0 ? '1' : '0.01'}
                min="0"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label>Currency</Label>
              <Select value={currency} onValueChange={handleCurrencyChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Currency" />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCY_LIST.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Exchange rate row if currency differs from trip baseCurrency */}
          {currency !== trip.baseCurrency && (
            <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-muted-foreground">
                  1 {currency} =
                </span>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.0001"
                    min="0.0001"
                    value={customRateInput}
                    onChange={(e) => setCustomRateInput(e.target.value)}
                    className="h-7 w-24 text-right text-xs"
                    aria-label="Exchange rate to base currency"
                  />
                  <span className="font-medium">{trip.baseCurrency}</span>
                </div>
              </div>
              {amountValid && (
                <div className="flex items-center justify-between border-t pt-1.5 text-foreground">
                  <span>Converted total ({trip.baseCurrency})</span>
                  <span className="font-semibold">
                    {formatMoney(baseAmountMinor, trip.baseCurrency)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Category Pills */}
          <div className="space-y-1.5">
            <Label>Category</Label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = category === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCategory(opt.value)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <Icon className="size-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date/Time & Paid By */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-date">Date & Time</Label>
              <Input
                id="expense-date"
                type="datetime-local"
                value={dateInput}
                onChange={(e) => handleDateChange(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Paid By</Label>
              <Select value={paidByMemberId} onValueChange={setPaidByMemberId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Who paid?" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="inline-block size-2.5 rounded-full"
                          style={{ backgroundColor: m.avatarColor }}
                        />
                        {m.name}
                        {m.id === currentMember?.id ? ' (You)' : ''}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Optional Route Stop Link */}
          {stops.length > 0 && (
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <MapPin className="size-3.5 text-muted-foreground" />
                Route Stop (Optional)
              </Label>
              <Select
                value={stopId || '__general__'}
                onValueChange={(val) =>
                  setStopId(val === '__general__' ? '' : val)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="General / Whole Trip" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__general__">General / Whole Trip</SelectItem>
                  {stops
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Fixed / Advance Cost Switch */}
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="space-y-0.5 pr-3">
              <Label
                htmlFor="fixed-advance-switch"
                className="flex items-center gap-1.5 text-sm font-medium cursor-pointer"
              >
                <Lock className="size-3.5 text-amber-500" />
                Fixed / Advance Cost
              </Label>
              <p className="text-xs text-muted-foreground">
                Pre-booked stays, group passes, or non-negotiable shared costs
              </p>
            </div>
            <Switch
              id="fixed-advance-switch"
              checked={isFixedAdvance}
              onCheckedChange={setIsFixedAdvance}
            />
          </div>

          {/* Split Type & Participants */}
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-sm font-medium">Split Between</Label>
              <Tabs
                value={splitType}
                onValueChange={(val) => setSplitType(val as SplitType)}
              >
                <TabsList className="h-8">
                  <TabsTrigger value="equal" className="px-3 text-xs">
                    Equal
                  </TabsTrigger>
                  <TabsTrigger value="exact" className="px-3 text-xs">
                    Exact
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="equal" className="hidden" />
                <TabsContent value="exact" className="hidden" />
              </Tabs>
            </div>

            {splitType === 'exact' && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Enter exact shares in {trip.baseCurrency}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={handleFillExactEqually}
                  disabled={!amountValid || selectedMemberIds.length === 0}
                >
                  <Sparkles className="mr-1 size-3" />
                  Split equally
                </Button>
              </div>
            )}

            <div className="space-y-2">
              {members.map((member) => {
                const isNaturallyEligible = naturalEligibleIds.has(member.id);
                const isEligible = eligibleIds.has(member.id);
                const isSelected = selectedMemberIds.includes(member.id);
                const isOverridden = adminOverrideIncludedIds.includes(member.id);
                const ineligibleReason = getIneligibleReason(member);

                return (
                  <div
                    key={member.id}
                    className={cn(
                      'flex flex-col gap-2 rounded-md border px-3 py-2 transition-colors sm:flex-row sm:items-center sm:justify-between',
                      !isEligible
                        ? 'border-dashed bg-muted/40 opacity-75'
                        : isSelected
                          ? 'border-primary/40 bg-primary/5'
                          : 'bg-background'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        id={`member-split-${member.id}`}
                        checked={isSelected}
                        disabled={!isEligible}
                        onCheckedChange={(checked) =>
                          handleToggleMemberSelection(member.id, checked === true)
                        }
                      />
                      <span
                        className="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                        style={{ backgroundColor: member.avatarColor }}
                      >
                        {member.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <label
                          htmlFor={`member-split-${member.id}`}
                          className={cn(
                            'text-sm font-medium truncate',
                            isEligible ? 'cursor-pointer' : 'cursor-not-allowed'
                          )}
                        >
                          {member.name}
                        </label>
                        {!isNaturallyEligible && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] px-1.5 py-0"
                          >
                            {ineligibleReason}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pl-7 sm:pl-0">
                      {/* Admin Override Toggle for naturally ineligible members */}
                      {!isNaturallyEligible && isAdmin && (
                        <Button
                          type="button"
                          variant={isOverridden ? 'secondary' : 'outline'}
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={() =>
                            handleToggleAdminOverride(member.id, !isOverridden)
                          }
                        >
                          <ShieldAlert className="mr-1 size-3" />
                          {isOverridden ? 'Override active' : 'Admin: Include anyway'}
                        </Button>
                      )}

                      {/* Share Preview or Exact Input */}
                      {isEligible && isSelected && splitType === 'equal' && (
                        <span className="text-xs font-semibold tabular-nums text-foreground">
                          {amountValid
                            ? formatMoney(
                                equalSplits[member.id] ?? 0,
                                trip.baseCurrency
                              )
                            : formatMoney(0, trip.baseCurrency)}
                        </span>
                      )}

                      {isEligible && isSelected && splitType === 'exact' && (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted-foreground">
                            {baseCurrencyInfo.symbol}
                          </span>
                          <Input
                            type="number"
                            inputMode="decimal"
                            step={
                              baseCurrencyInfo.minorDecimals === 0 ? '1' : '0.01'
                            }
                            min="0"
                            placeholder="0.00"
                            value={exactAmountInputs[member.id] ?? ''}
                            onChange={(e) =>
                              setExactAmountInputs((prev) => ({
                                ...prev,
                                [member.id]: e.target.value,
                              }))
                            }
                            className="h-7 w-24 text-right text-xs tabular-nums"
                            aria-label={`Exact share for ${member.name}`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Rounding / Validation Footer */}
            {amountValid && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
                {splitType === 'equal' ? (
                  <>
                    <span className="text-muted-foreground">
                      {selectedMemberIds.length} participant
                      {selectedMemberIds.length === 1 ? '' : 's'} selected
                    </span>
                    {selectedMemberIds.length > 0 ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3.5" />
                        Total:{' '}
                        {formatMoney(
                          Object.values(equalSplits).reduce((a, b) => a + b, 0),
                          trip.baseCurrency
                        )}{' '}
                        (100% matched)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-destructive">
                        <AlertCircle className="size-3.5" />
                        Select at least one participant
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="text-muted-foreground">
                      Allocated:{' '}
                      {formatMoney(exactValidation.sumMinor, trip.baseCurrency)} /{' '}
                      {formatMoney(baseAmountMinor, trip.baseCurrency)}
                    </span>
                    {exactValidation.valid ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3.5" />
                        Matches 100%
                      </span>
                    ) : exactValidation.diffMinor > 0 ? (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                        <AlertCircle className="size-3.5" />
                        Remaining:{' '}
                        {formatMoney(exactValidation.diffMinor, trip.baseCurrency)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-destructive">
                        <AlertCircle className="size-3.5" />
                        Over by:{' '}
                        {formatMoney(
                          Math.abs(exactValidation.diffMinor),
                          trip.baseCurrency
                        )}
                      </span>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {isSaving
                ? 'Saving...'
                : editingExpense
                  ? 'Save Changes'
                  : 'Add Expense'}
            </Button>
          </DialogFooter>
        </form>
    </>
  );
}
