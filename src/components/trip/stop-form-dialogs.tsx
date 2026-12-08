'use client';

import * as React from 'react';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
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
import type { TravelMode } from '@/types/trip';

export interface StopFormState {
  name: string;
  location: string;
  arrivalAt: string;
  departureAt: string;
  durationLabel: string;
  notes: string;
  travelModeToNext: TravelMode;
}

export interface TravelModeOption {
  value: TravelMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

interface StopFormDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  submitLabel: string;
  form: StopFormState;
  setForm: React.Dispatch<React.SetStateAction<StopFormState>>;
  isSubmitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
  showTravelMode?: boolean;
  travelModes?: TravelModeOption[];
  idPrefix: string;
}

export function StopFormDialog({
  open,
  onClose,
  title,
  description,
  submitLabel,
  form,
  setForm,
  isSubmitting,
  onSubmit,
  showTravelMode = false,
  travelModes = [],
  idPrefix,
}: StopFormDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3.5 py-4">
            <div className="grid gap-1.5">
              <Label htmlFor={`${idPrefix}-stop-name`}>Stop Name *</Label>
              <Input
                id={`${idPrefix}-stop-name`}
                placeholder="e.g., Jaipur — Pink City"
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
                required
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${idPrefix}-stop-location`}>
                Place / Address (for map)
              </Label>
              <Input
                id={`${idPrefix}-stop-location`}
                placeholder="e.g., Jaipur, Rajasthan, India"
                value={form.location}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, location: e.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`${idPrefix}-stop-arrival`}>Arrival</Label>
                <Input
                  id={`${idPrefix}-stop-arrival`}
                  type="datetime-local"
                  value={form.arrivalAt}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, arrivalAt: e.target.value }))
                  }
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${idPrefix}-stop-departure`}>Departure</Label>
                <Input
                  id={`${idPrefix}-stop-departure`}
                  type="datetime-local"
                  value={form.departureAt}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      departureAt: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div
              className={
                showTravelMode
                  ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                  : 'grid gap-1.5'
              }
            >
              <div className="grid gap-1.5">
                <Label htmlFor={`${idPrefix}-stop-duration`}>Duration</Label>
                <Input
                  id={`${idPrefix}-stop-duration`}
                  placeholder="e.g., 2 nights, 4 hrs"
                  value={form.durationLabel}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      durationLabel: e.target.value,
                    }))
                  }
                />
              </div>

              {showTravelMode && (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${idPrefix}-stop-mode`}>
                    Travel Mode to Next
                  </Label>
                  <Select
                    value={form.travelModeToNext}
                    onValueChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        travelModeToNext: value as TravelMode,
                      }))
                    }
                  >
                    <SelectTrigger
                      id={`${idPrefix}-stop-mode`}
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {travelModes.map(({ value, label, Icon }) => (
                        <SelectItem key={value} value={value}>
                          <Icon className="size-3.5" />
                          <span>{label}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${idPrefix}-stop-notes`}>Notes</Label>
              <Textarea
                id={`${idPrefix}-stop-notes`}
                rows={2}
                placeholder="Hotel details, sightseeing spots, meeting point…"
                value={form.notes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, notes: e.target.value }))
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="size-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
