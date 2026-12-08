'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Bus,
  Car,
  Clock,
  Columns2,
  Footprints,
  List,
  Loader2,
  Lock,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Receipt,
  Route,
  Sparkles,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { geocodeLocation } from '@/lib/geocoding/nominatim';
import { formatMoney } from '@/lib/finance/currency';
import { cn } from '@/lib/utils';
import type { Expense, RouteStop, TravelMode, Trip } from '@/types/trip';

const RouteMap = dynamic(
  () => import('./route-map').then((mod) => mod.RouteMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[360px] lg:h-[500px] w-full items-center justify-center rounded-xl border bg-muted/25">
        <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
          <MapIcon className="size-6 animate-pulse" />
          <span>Loading interactive map…</span>
        </div>
      </div>
    ),
  }
);

export interface RoutePlannerProps {
  trip: Trip;
  stops: RouteStop[];
  expenses?: Expense[];
  isClosed: boolean;
  onAddExpenseForStop?: (stopId: string) => void;
  onAddStop: (stop: Omit<RouteStop, 'id' | 'tripId'>) => Promise<string>;
  onInsertStopBetween: (
    prevOrder: number,
    nextOrder: number | null,
    stop: Omit<RouteStop, 'id' | 'tripId' | 'order'>
  ) => Promise<string>;
  onReorderStops: (orderedIds: string[]) => Promise<void>;
  onUpdateStop: (stopId: string, patch: Partial<RouteStop>) => Promise<void>;
  onDeleteStop: (stopId: string) => Promise<void>;
}

const TRAVEL_MODES: Array<{
  value: TravelMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'car', label: 'Car / Cab', Icon: Car },
  { value: 'bus', label: 'Bus', Icon: Bus },
  { value: 'train', label: 'Train', Icon: TrainFront },
  { value: 'flight', label: 'Flight', Icon: Plane },
  { value: 'bike', label: 'Bike / Two-wheeler', Icon: Bike },
  { value: 'walk', label: 'Walking', Icon: Footprints },
];

interface StopFormState {
  name: string;
  location: string;
  arrivalAt: string;
  departureAt: string;
  durationLabel: string;
  notes: string;
  travelModeToNext: TravelMode;
}

const EMPTY_FORM: StopFormState = {
  name: '',
  location: '',
  arrivalAt: '',
  departureAt: '',
  durationLabel: '',
  notes: '',
  travelModeToNext: 'car',
};

function toDateTimeLocal(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDateTimeLocal(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function formatStopTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

type InsertTarget =
  | { mode: 'append' }
  | { mode: 'between'; prevOrder: number; nextOrder: number | null; label: string };

export function RoutePlanner({
  trip,
  stops,
  expenses = [],
  isClosed,
  onAddExpenseForStop,
  onAddStop,
  onInsertStopBetween,
  onReorderStops,
  onUpdateStop,
  onDeleteStop,
}: RoutePlannerProps) {
  const sortedStops = React.useMemo(
    () => [...stops].sort((a, b) => a.order - b.order),
    [stops]
  );

  const stopSpendMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of expenses) {
      if (exp.stopId) {
        map.set(exp.stopId, (map.get(exp.stopId) ?? 0) + exp.baseAmountMinor);
      }
    }
    return map;
  }, [expenses]);

  const [viewMode, setViewMode] = React.useState<'split' | 'timeline' | 'map'>(
    'split'
  );
  const [selectedStopId, setSelectedStopId] = React.useState<string | null>(
    null
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [isSeedingOriginDest, setIsSeedingOriginDest] = React.useState(false);

  // Add / Insert dialog state
  const [insertTarget, setInsertTarget] = React.useState<InsertTarget | null>(
    null
  );
  const [addForm, setAddForm] = React.useState<StopFormState>(EMPTY_FORM);
  const [isSubmittingAdd, setIsSubmittingAdd] = React.useState(false);

  // Edit dialog state
  const [editingStop, setEditingStop] = React.useState<RouteStop | null>(null);
  const [editForm, setEditForm] = React.useState<StopFormState>(EMPTY_FORM);
  const [isSubmittingEdit, setIsSubmittingEdit] = React.useState(false);

  const geocodeInBackground = React.useCallback(
    (stopId: string, query: string) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      void (async () => {
        const result = await geocodeLocation(trimmed);
        if (!result) return;
        try {
          await onUpdateStop(stopId, {
            lat: result.lat,
            lng: result.lng,
          });
        } catch {
          // Non-blocking: ignore background coordinate update failures
        }
      })();
    },
    [onUpdateStop]
  );

  const openAddDialog = (target: InsertTarget) => {
    setInsertTarget(target);
    setAddForm(EMPTY_FORM);
  };

  const openEditDialog = (stop: RouteStop) => {
    setEditingStop(stop);
    setEditForm({
      name: stop.name,
      location: stop.location ?? '',
      arrivalAt: toDateTimeLocal(stop.arrivalAt),
      departureAt: toDateTimeLocal(stop.departureAt),
      durationLabel: stop.durationLabel ?? '',
      notes: stop.notes ?? '',
      travelModeToNext: stop.travelModeToNext ?? 'car',
    });
  };

  const handleAddSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!insertTarget || isClosed) return;
    const name = addForm.name.trim();
    if (!name) {
      toast.error('Please enter a stop name.');
      return;
    }

    const location = addForm.location.trim();
    const baseStop: Omit<RouteStop, 'id' | 'tripId' | 'order'> = {
      name,
      location: location || undefined,
      arrivalAt: fromDateTimeLocal(addForm.arrivalAt),
      departureAt: fromDateTimeLocal(addForm.departureAt),
      durationLabel: addForm.durationLabel.trim(),
      notes: addForm.notes.trim(),
      travelModeToNext: addForm.travelModeToNext,
    };

    setIsSubmittingAdd(true);
    try {
      let newId = '';
      if (insertTarget.mode === 'between') {
        newId = await onInsertStopBetween(
          insertTarget.prevOrder,
          insertTarget.nextOrder,
          baseStop
        );
      } else if (sortedStops.length > 0) {
        const lastStop = sortedStops[sortedStops.length - 1];
        newId = await onInsertStopBetween(lastStop.order, null, baseStop);
      } else {
        newId = await onAddStop({
          ...baseStop,
          order: 1,
        });
      }

      setInsertTarget(null);
      setAddForm(EMPTY_FORM);
      setSelectedStopId(newId);
      toast.success(`Added "${name}" to route.`);

      // Non-blocking geocoding for map plotting
      geocodeInBackground(newId, location || name);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to add route stop.'
      );
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const handleEditSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingStop || isClosed) return;
    const name = editForm.name.trim();
    if (!name) {
      toast.error('Stop name cannot be empty.');
      return;
    }

    const location = editForm.location.trim();
    const patch: Partial<RouteStop> = {
      name,
      location: location || undefined,
      arrivalAt: fromDateTimeLocal(editForm.arrivalAt),
      departureAt: fromDateTimeLocal(editForm.departureAt),
      durationLabel: editForm.durationLabel.trim(),
      notes: editForm.notes.trim(),
    };

    const queryChanged =
      name !== editingStop.name || location !== (editingStop.location ?? '');
    const missingCoords =
      typeof editingStop.lat !== 'number' || typeof editingStop.lng !== 'number';

    setIsSubmittingEdit(true);
    try {
      await onUpdateStop(editingStop.id, patch);
      const targetId = editingStop.id;
      setEditingStop(null);
      toast.success(`Updated "${name}".`);

      if (queryChanged || missingCoords) {
        geocodeInBackground(targetId, location || name);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to update stop.'
      );
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleMoveStop = async (index: number, direction: 'up' | 'down') => {
    if (isClosed) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sortedStops.length) return;

    const reordered = [...sortedStops];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setBusyId(moved.id);
    try {
      await onReorderStops(reordered.map((s) => s.id));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to reorder stops.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteStop = async (stop: RouteStop) => {
    if (isClosed) return;
    setBusyId(stop.id);
    try {
      await onDeleteStop(stop.id);
      if (selectedStopId === stop.id) {
        setSelectedStopId(null);
      }
      toast.success(`Removed "${stop.name}".`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to remove stop.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleTravelModeChange = async (stopId: string, mode: TravelMode) => {
    if (isClosed) return;
    setBusyId(stopId);
    try {
      await onUpdateStop(stopId, { travelModeToNext: mode });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to update travel mode.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedOriginDestination = async () => {
    if (isClosed) return;
    const origin = trip.origin?.trim();
    const destination = trip.destination?.trim();
    if (!origin && !destination) return;

    setIsSeedingOriginDest(true);
    try {
      if (origin) {
        const originId = await onAddStop({
          name: origin,
          location: origin,
          order: 1,
          arrivalAt: null,
          departureAt: null,
          durationLabel: 'Start',
          notes: '',
          travelModeToNext: destination ? 'car' : null,
        });
        geocodeInBackground(originId, origin);
      }

      if (destination) {
        const destId = await onAddStop({
          name: destination,
          location: destination,
          order: origin ? 2 : 1,
          arrivalAt: null,
          departureAt: null,
          durationLabel: 'Destination',
          notes: '',
          travelModeToNext: null,
        });
        geocodeInBackground(destId, destination);
      }

      toast.success('Initialized route from trip origin & destination.');
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to initialize route stops.'
      );
    } finally {
      setIsSeedingOriginDest(false);
    }
  };

  const showTimeline = viewMode === 'split' || viewMode === 'timeline';
  const showMap = viewMode === 'split' || viewMode === 'map';

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Route className="size-5 text-primary" />
                Trip Route &amp; Itinerary
              </CardTitle>
              <Badge variant="secondary">
                {sortedStops.length}{' '}
                {sortedStops.length === 1 ? 'stop' : 'stops'}
              </Badge>
              {isClosed && (
                <Badge variant="outline" className="gap-1">
                  <Lock className="size-3" />
                  Read-only (Trip Closed)
                </Badge>
              )}
            </div>
            <CardDescription>
              {trip.origin || trip.destination
                ? `${trip.origin || 'Origin'} → ${trip.destination || 'Destination'}`
                : 'Plan stops, travel modes, and timings along your journey.'}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Switcher */}
            <div className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5">
              <Button
                type="button"
                size="xs"
                variant={viewMode === 'split' ? 'default' : 'ghost'}
                onClick={() => setViewMode('split')}
                className="gap-1"
              >
                <Columns2 className="size-3.5" />
                <span className="hidden sm:inline">Split</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant={viewMode === 'timeline' ? 'default' : 'ghost'}
                onClick={() => setViewMode('timeline')}
                className="gap-1"
              >
                <List className="size-3.5" />
                <span>Timeline</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant={viewMode === 'map' ? 'default' : 'ghost'}
                onClick={() => setViewMode('map')}
                className="gap-1"
              >
                <MapIcon className="size-3.5" />
                <span>Map</span>
              </Button>
            </div>

            {!isClosed && (
              <Button
                type="button"
                size="sm"
                onClick={() => openAddDialog({ mode: 'append' })}
                className="gap-1.5"
              >
                <Plus className="size-4" />
                Add Stop
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* Main Content Grid */}
      <div
        className={cn(
          'grid gap-6',
          viewMode === 'split' ? 'lg:grid-cols-12' : 'grid-cols-1'
        )}
      >
        {/* Vertical Timeline */}
        {showTimeline && (
          <div
            className={cn(
              viewMode === 'split' ? 'lg:col-span-7' : 'col-span-1'
            )}
          >
            {sortedStops.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <MapPin className="size-6" />
                  </div>
                  <h3 className="text-base font-semibold">No route stops yet</h3>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    Build your trip timeline from origin to destination, add
                    intermediate stops, and choose how you travel between each
                    leg.
                  </p>
                  {!isClosed && (
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <Button
                        type="button"
                        onClick={() => openAddDialog({ mode: 'append' })}
                        className="gap-1.5"
                      >
                        <Plus className="size-4" />
                        Add First Stop
                      </Button>
                      {(trip.origin || trip.destination) && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isSeedingOriginDest}
                          onClick={handleSeedOriginDestination}
                          className="gap-1.5"
                        >
                          {isSeedingOriginDest ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Sparkles className="size-4" />
                          )}
                          Use {trip.origin || 'Origin'} →{' '}
                          {trip.destination || 'Destination'}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-0">
                {sortedStops.map((stop, index) => {
                  const isOrigin = index === 0;
                  const isDestination =
                    sortedStops.length > 1 && index === sortedStops.length - 1;
                  const nextStop =
                    index < sortedStops.length - 1
                      ? sortedStops[index + 1]
                      : null;
                  const isSelected = selectedStopId === stop.id;
                  const isBusy = busyId === stop.id;
                  const stopSpendMinor = stopSpendMap.get(stop.id) ?? 0;
                  const hasCoords =
                    typeof stop.lat === 'number' &&
                    Number.isFinite(stop.lat) &&
                    typeof stop.lng === 'number' &&
                    Number.isFinite(stop.lng);

                  const arrivalText = formatStopTime(stop.arrivalAt);
                  const departureText = formatStopTime(stop.departureAt);
                  const currentMode: TravelMode =
                    stop.travelModeToNext ?? 'car';

                  return (
                    <React.Fragment key={stop.id}>
                      {/* Stop Row */}
                      <div className="relative flex gap-3 sm:gap-4">
                        {/* Left Timeline Rail + Marker */}
                        <div className="flex flex-col items-center">
                          <button
                            type="button"
                            onClick={() => setSelectedStopId(stop.id)}
                            title="Highlight stop on map"
                            className={cn(
                              'z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold shadow-xs transition-transform hover:scale-105',
                              isOrigin
                                ? 'border-emerald-200 bg-emerald-600 text-white dark:border-emerald-900'
                                : isDestination
                                  ? 'border-rose-200 bg-rose-600 text-white dark:border-rose-900'
                                  : 'border-primary/25 bg-primary text-primary-foreground',
                              isSelected && 'ring-3 ring-primary/35 scale-105'
                            )}
                          >
                            {index + 1}
                          </button>
                          {nextStop && (
                            <div className="w-0.5 flex-1 bg-border" />
                          )}
                        </div>

                        {/* Stop Card */}
                        <Card
                          onClick={() => setSelectedStopId(stop.id)}
                          className={cn(
                            'mb-1 flex-1 cursor-pointer transition-colors hover:border-primary/40',
                            isSelected &&
                              'border-primary ring-1 ring-primary/30'
                          )}
                        >
                          <CardContent className="p-4">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-semibold sm:text-base">
                                    {stop.name}
                                  </h3>
                                  {isOrigin && (
                                    <Badge className="bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/15 dark:text-emerald-400">
                                      Origin
                                    </Badge>
                                  )}
                                  {isDestination && (
                                    <Badge className="bg-rose-600/15 text-rose-700 hover:bg-rose-600/15 dark:text-rose-400">
                                      Destination
                                    </Badge>
                                  )}
                                  {stop.durationLabel && (
                                    <Badge
                                      variant="secondary"
                                      className="gap-1 text-xs"
                                    >
                                      <Clock className="size-3" />
                                      {stop.durationLabel}
                                    </Badge>
                                  )}
                                  {stopSpendMinor > 0 && (
                                    <Badge
                                      variant="outline"
                                      className="gap-1 border-primary/30 bg-primary/5 text-primary text-xs font-mono"
                                    >
                                      <Receipt className="size-3" />
                                      {formatMoney(stopSpendMinor, trip.baseCurrency)}
                                    </Badge>
                                  )}
                                </div>

                                {stop.location && (
                                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                    <MapPin className="size-3.5 shrink-0" />
                                    <span className="truncate">
                                      {stop.location}
                                    </span>
                                    {hasCoords ? (
                                      <span className="inline-block size-1.5 rounded-full bg-emerald-500" title="Mapped" />
                                    ) : null}
                                  </p>
                                )}

                                {(arrivalText || departureText) && (
                                  <p className="text-xs text-muted-foreground">
                                    {arrivalText && (
                                      <span>Arr: {arrivalText}</span>
                                    )}
                                    {arrivalText && departureText && (
                                      <span className="mx-1.5">·</span>
                                    )}
                                    {departureText && (
                                      <span>Dep: {departureText}</span>
                                    )}
                                  </p>
                                )}

                                {stop.notes && (
                                  <p className="pt-1 text-xs leading-relaxed text-foreground/85">
                                    {stop.notes}
                                  </p>
                                )}
                              </div>

                              {/* Stop Action Buttons */}
                              {!isClosed && (
                                <div
                                  className="flex shrink-0 items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {onAddExpenseForStop && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-7 gap-1 px-2 text-xs mr-1"
                                      onClick={() => onAddExpenseForStop(stop.id)}
                                      title={`Add expense at ${stop.name}`}
                                    >
                                      <Plus className="size-3" />
                                      <span className="hidden sm:inline">Expense</span>
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    disabled={index === 0 || isBusy}
                                    onClick={() => handleMoveStop(index, 'up')}
                                    title="Move up"
                                    aria-label={`Move ${stop.name} up`}
                                  >
                                    <ArrowUp className="size-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    disabled={
                                      index === sortedStops.length - 1 || isBusy
                                    }
                                    onClick={() =>
                                      handleMoveStop(index, 'down')
                                    }
                                    title="Move down"
                                    aria-label={`Move ${stop.name} down`}
                                  >
                                    <ArrowDown className="size-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    disabled={isBusy}
                                    onClick={() => openEditDialog(stop)}
                                    title="Edit stop"
                                    aria-label={`Edit ${stop.name}`}
                                  >
                                    <Pencil className="size-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteStop(stop)}
                                    title="Delete stop"
                                    aria-label={`Delete ${stop.name}`}
                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="size-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="size-3.5" />
                                    )}
                                  </Button>
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      </div>

                      {/* Connector between consecutive stops: Travel Mode + Inline Add Stop Here */}
                      {nextStop && (
                        <div className="relative flex gap-3 sm:gap-4">
                          <div className="flex w-8 shrink-0 justify-center">
                            <div className="w-0.5 bg-border" />
                          </div>
                          <div className="flex flex-1 flex-wrap items-center justify-between gap-2 py-2.5">
                            {/* Travel Mode Selector Pill */}
                            <Select
                              value={currentMode}
                              disabled={isClosed || isBusy}
                              onValueChange={(value) =>
                                handleTravelModeChange(
                                  stop.id,
                                  value as TravelMode
                                )
                              }
                            >
                              <SelectTrigger
                                size="sm"
                                className="h-7 rounded-full border-dashed bg-muted/40 px-3 text-xs font-medium"
                                aria-label={`Travel mode from ${stop.name} to ${nextStop.name}`}
                              >
                                <SelectValue placeholder="Travel mode" />
                              </SelectTrigger>
                              <SelectContent>
                                {TRAVEL_MODES.map(
                                  ({ value, label, Icon }) => (
                                    <SelectItem key={value} value={value}>
                                      <Icon className="size-3.5" />
                                      <span>{label}</span>
                                    </SelectItem>
                                  )
                                )}
                              </SelectContent>
                            </Select>

                            {/* Inline + Add Stop Here */}
                            {!isClosed && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={() =>
                                  openAddDialog({
                                    mode: 'between',
                                    prevOrder: stop.order,
                                    nextOrder: nextStop.order,
                                    label: `Between ${stop.name} and ${nextStop.name}`,
                                  })
                                }
                                className="h-7 rounded-full border border-dashed border-border/80 px-2.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-primary"
                              >
                                <Plus className="size-3" />
                                Add Stop Here
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}

                {/* Append Stop at End */}
                {!isClosed && (
                  <div className="flex gap-3 pt-2 sm:gap-4">
                    <div className="flex w-8 shrink-0 justify-center" />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openAddDialog({ mode: 'append' })}
                      className="w-full border-dashed sm:w-auto"
                    >
                      <Plus className="size-4" />
                      Add Next Stop
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Interactive Leaflet Map */}
        {showMap && (
          <div
            className={cn(
              viewMode === 'split'
                ? 'lg:col-span-5 lg:sticky lg:top-20 lg:self-start'
                : 'col-span-1'
            )}
          >
            <RouteMap
              stops={sortedStops}
              selectedStopId={selectedStopId}
              onSelectStop={setSelectedStopId}
            />
          </div>
        )}
      </div>

      {/* Add / Insert Stop Dialog */}
      <Dialog
        open={insertTarget !== null}
        onOpenChange={(open) => {
          if (!open) setInsertTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleAddSubmit}>
            <DialogHeader>
              <DialogTitle>
                {insertTarget?.mode === 'between'
                  ? 'Insert Intermediate Stop'
                  : 'Add Route Stop'}
              </DialogTitle>
              <DialogDescription>
                {insertTarget?.mode === 'between'
                  ? insertTarget.label
                  : 'Add a new stop to your trip timeline. Coordinates are resolved automatically for the map.'}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-3.5 py-4">
              <div className="grid gap-1.5">
                <Label htmlFor="add-stop-name">Stop Name *</Label>
                <Input
                  id="add-stop-name"
                  placeholder="e.g., Jaipur — Pink City"
                  value={addForm.name}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="add-stop-location">
                  Place / Address (for map)
                </Label>
                <Input
                  id="add-stop-location"
                  placeholder="e.g., Jaipur, Rajasthan, India"
                  value={addForm.location}
                  onChange={(e) =>
                    setAddForm((prev) => ({
                      ...prev,
                      location: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="add-stop-arrival">Arrival</Label>
                  <Input
                    id="add-stop-arrival"
                    type="datetime-local"
                    value={addForm.arrivalAt}
                    onChange={(e) =>
                      setAddForm((prev) => ({
                        ...prev,
                        arrivalAt: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="add-stop-departure">Departure</Label>
                  <Input
                    id="add-stop-departure"
                    type="datetime-local"
                    value={addForm.departureAt}
                    onChange={(e) =>
                      setAddForm((prev) => ({
                        ...prev,
                        departureAt: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="add-stop-duration">Duration</Label>
                  <Input
                    id="add-stop-duration"
                    placeholder="e.g., 2 nights, 4 hrs"
                    value={addForm.durationLabel}
                    onChange={(e) =>
                      setAddForm((prev) => ({
                        ...prev,
                        durationLabel: e.target.value,
                      }))
                    }
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="add-stop-mode">Travel Mode to Next</Label>
                  <Select
                    value={addForm.travelModeToNext}
                    onValueChange={(value) =>
                      setAddForm((prev) => ({
                        ...prev,
                        travelModeToNext: value as TravelMode,
                      }))
                    }
                  >
                    <SelectTrigger id="add-stop-mode" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TRAVEL_MODES.map(({ value, label, Icon }) => (
                        <SelectItem key={value} value={value}>
                          <Icon className="size-3.5" />
                          <span>{label}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="add-stop-notes">Notes</Label>
                <Textarea
                  id="add-stop-notes"
                  rows={2}
                  placeholder="Hotel details, sightseeing spots, meeting point…"
                  value={addForm.notes}
                  onChange={(e) =>
                    setAddForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setInsertTarget(null)}
                disabled={isSubmittingAdd}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingAdd}>
                {isSubmittingAdd && (
                  <Loader2 className="size-4 animate-spin" />
                )}
                Save Stop
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Stop Dialog */}
      <Dialog
        open={editingStop !== null}
        onOpenChange={(open) => {
          if (!open) setEditingStop(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleEditSubmit}>
            <DialogHeader>
              <DialogTitle>Edit Route Stop</DialogTitle>
              <DialogDescription>
                Update stop details, schedule, or notes.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-3.5 py-4">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-stop-name">Stop Name *</Label>
                <Input
                  id="edit-stop-name"
                  value={editForm.name}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="edit-stop-location">
                  Place / Address (for map)
                </Label>
                <Input
                  id="edit-stop-location"
                  placeholder="e.g., Udaipur, Rajasthan, India"
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      location: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="edit-stop-arrival">Arrival</Label>
                  <Input
                    id="edit-stop-arrival"
                    type="datetime-local"
                    value={editForm.arrivalAt}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        arrivalAt: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="edit-stop-departure">Departure</Label>
                  <Input
                    id="edit-stop-departure"
                    type="datetime-local"
                    value={editForm.departureAt}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        departureAt: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="edit-stop-duration">Duration</Label>
                <Input
                  id="edit-stop-duration"
                  placeholder="e.g., 2 nights, 4 hrs"
                  value={editForm.durationLabel}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      durationLabel: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="edit-stop-notes">Notes</Label>
                <Textarea
                  id="edit-stop-notes"
                  rows={2}
                  placeholder="Hotel details, sightseeing spots, meeting point…"
                  value={editForm.notes}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingStop(null)}
                disabled={isSubmittingEdit}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingEdit}>
                {isSubmittingEdit && (
                  <Loader2 className="size-4 animate-spin" />
                )}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default RoutePlanner;
