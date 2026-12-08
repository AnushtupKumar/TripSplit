"use client";

import * as React from "react";
import {
  CalendarClock,
  Check,
  Copy,
  Link2,
  MoreVertical,
  RotateCcw,
  Shield,
  ShieldOff,
  UserMinus,
  UserPlus,
  Users,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Trip, TripMember } from "@/types/trip";

export interface MembersPanelProps {
  trip: Trip;
  members: TripMember[];
  currentMember: TripMember | null;
  onUpdateMember: (
    memberId: string,
    patch: Partial<TripMember>
  ) => Promise<void>;
  onAddMemberManually?: (name: string, joinedAt: string) => Promise<void>;
}

function toDateTimeLocalValue(isoString?: string | null): string {
  const date = isoString ? new Date(isoString) : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${validDate.getFullYear()}-${pad(validDate.getMonth() + 1)}-${pad(
    validDate.getDate()
  )}T${pad(validDate.getHours())}:${pad(validDate.getMinutes())}`;
}

function formatDisplayDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MembersPanel({
  trip,
  members,
  currentMember,
  onUpdateMember,
  onAddMemberManually,
}: MembersPanelProps) {
  const isAdmin = currentMember?.role === "admin";

  const [copiedType, setCopiedType] = React.useState<"link" | "code" | null>(
    null
  );
  const [busyMemberId, setBusyMemberId] = React.useState<string | null>(null);

  // Add member form state
  const [newMemberName, setNewMemberName] = React.useState("");
  const [newMemberJoinedAt, setNewMemberJoinedAt] = React.useState(() =>
    toDateTimeLocalValue()
  );
  const [isAddingMember, setIsAddingMember] = React.useState(false);

  // Mark as Left dialog state
  const [leaveTarget, setLeaveTarget] = React.useState<TripMember | null>(null);
  const [leaveDateTime, setLeaveDateTime] = React.useState("");

  // Edit joinedAt dialog state
  const [joinTarget, setJoinTarget] = React.useState<TripMember | null>(null);
  const [joinDateTime, setJoinDateTime] = React.useState("");

  // Edit UPI ID dialog state
  const [upiTarget, setUpiTarget] = React.useState<TripMember | null>(null);
  const [upiInput, setUpiInput] = React.useState("");

  const invitePath = `/join/${trip.inviteCode}`;

  const handleCopy = async (type: "link" | "code") => {
    const value =
      type === "link"
        ? typeof window !== "undefined"
          ? `${window.location.origin}${invitePath}`
          : invitePath
        : trip.inviteCode;

    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      toast.success(
        type === "link"
          ? "Invite link copied to clipboard"
          : "Join code copied to clipboard"
      );
      window.setTimeout(() => {
        setCopiedType((prev) => (prev === type ? null : prev));
      }, 2000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleToggleRole = async (member: TripMember) => {
    const nextRole = member.role === "admin" ? "member" : "admin";
    setBusyMemberId(member.id);
    try {
      await onUpdateMember(member.id, { role: nextRole });
      toast.success(
        `${member.name} is now ${nextRole === "admin" ? "an Admin" : "a Member"}`
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update member role"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleReactivate = async (member: TripMember) => {
    setBusyMemberId(member.id);
    try {
      await onUpdateMember(member.id, { leftAt: null, isActive: true });
      toast.success(`${member.name} has been reactivated`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to reactivate member"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const openLeaveDialog = (member: TripMember) => {
    setLeaveTarget(member);
    setLeaveDateTime(toDateTimeLocalValue(member.leftAt));
  };

  const handleConfirmLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveTarget) return;

    const parsed = new Date(leaveDateTime);
    if (Number.isNaN(parsed.getTime())) {
      toast.error("Please enter a valid date and time");
      return;
    }

    setBusyMemberId(leaveTarget.id);
    try {
      await onUpdateMember(leaveTarget.id, {
        isActive: false,
        leftAt: parsed.toISOString(),
      });
      toast.success(`${leaveTarget.name} marked as left`);
      setLeaveTarget(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to mark member as left"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const openJoinDialog = (member: TripMember) => {
    setJoinTarget(member);
    setJoinDateTime(toDateTimeLocalValue(member.joinedAt));
  };

  const handleConfirmJoinDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinTarget) return;

    const parsed = new Date(joinDateTime);
    if (Number.isNaN(parsed.getTime())) {
      toast.error("Please enter a valid date and time");
      return;
    }

    setBusyMemberId(joinTarget.id);
    try {
      await onUpdateMember(joinTarget.id, {
        joinedAt: parsed.toISOString(),
      });
      toast.success(`Updated join date for ${joinTarget.name}`);
      setJoinTarget(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update join date"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddMemberManually) return;

    const trimmedName = newMemberName.trim();
    if (!trimmedName) {
      toast.error("Please enter a member name");
      return;
    }

    const parsed = new Date(newMemberJoinedAt);
    if (Number.isNaN(parsed.getTime())) {
      toast.error("Please enter a valid join date and time");
      return;
    }

    setIsAddingMember(true);
    try {
      await onAddMemberManually(trimmedName, parsed.toISOString());
      toast.success(`${trimmedName} added to the trip`);
      setNewMemberName("");
      setNewMemberJoinedAt(toDateTimeLocalValue());
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to add member"
      );
    } finally {
      setIsAddingMember(false);
    }
  };

  const activeCount = members.filter((m) => m.isActive && !m.leftAt).length;

  return (
    <div className="space-y-6">
      {/* Shareable Invite Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Link2 className="size-4 text-primary" />
            Invite Friends to {trip.name}
          </CardTitle>
          <CardDescription>
            Share the invite link or join code so others can join this trip and
            split expenses.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Join Code
            </span>
            <code className="rounded-md border bg-muted px-2.5 py-1 font-mono text-sm font-semibold tracking-widest">
              {trip.inviteCode}
            </code>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleCopy("code")}
            >
              {copiedType === "code" ? (
                <Check className="size-4 text-emerald-500" />
              ) : (
                <Copy className="size-4" />
              )}
              Copy Join Code
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => handleCopy("link")}
            >
              {copiedType === "link" ? (
                <Check className="size-4" />
              ) : (
                <Link2 className="size-4" />
              )}
              Copy Invite Link
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Admin Quick Add Offline / Proxy Member Form */}
      {isAdmin && onAddMemberManually && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="size-4 text-primary" />
              Add Member Manually
            </CardTitle>
            <CardDescription>
              Add an offline or proxy group member without requiring them to
              sign in.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleAddMember}
              className="grid gap-4 sm:grid-cols-[1fr_220px_auto] sm:items-end"
            >
              <div className="space-y-1.5">
                <Label htmlFor="manual-member-name">Name</Label>
                <Input
                  id="manual-member-name"
                  placeholder="e.g. Alex"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  disabled={isAddingMember}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="manual-member-joined-at">Joined At</Label>
                <Input
                  id="manual-member-joined-at"
                  type="datetime-local"
                  value={newMemberJoinedAt}
                  onChange={(e) => setNewMemberJoinedAt(e.target.value)}
                  disabled={isAddingMember}
                />
              </div>
              <Button type="submit" disabled={isAddingMember}>
                <UserPlus className="size-4" />
                {isAddingMember ? "Adding..." : "Add Member"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Member List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" />
            Trip Members ({members.length})
          </CardTitle>
          <CardDescription>
            {activeCount} active {activeCount === 1 ? "member" : "members"} in
            this trip
          </CardDescription>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No members yet. Share the invite link to get started.
            </p>
          ) : (
            <div className="divide-y">
              {members.map((member) => {
                const isYou = currentMember?.id === member.id;
                const isActive = member.isActive && !member.leftAt;
                const isBusy = busyMemberId === member.id;

                return (
                  <div
                    key={member.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white shadow-xs"
                        style={{
                          backgroundColor: member.avatarColor || "#6366f1",
                        }}
                        aria-hidden="true"
                      >
                        {getInitials(member.name)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-medium">
                            {member.name}
                          </span>
                          {isYou && (
                            <Badge variant="outline" className="text-[11px]">
                              You
                            </Badge>
                          )}
                          <Badge
                            variant={
                              member.role === "admin" ? "default" : "secondary"
                            }
                          >
                            {member.role === "admin" ? "Admin" : "Member"}
                          </Badge>
                          {isActive ? (
                            <Badge
                              variant="outline"
                              className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            >
                              Active
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                            >
                              Left on{" "}
                              {member.leftAt
                                ? formatDisplayDate(member.leftAt)
                                : "Unknown"}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Joined {formatDisplayDate(member.joinedAt)}
                          {member.upiId ? (
                            <span className="ml-2 font-mono text-[11px] text-foreground/80">
                              • UPI: {member.upiId}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      {(isAdmin || isYou) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground"
                          onClick={() => {
                            setUpiTarget(member);
                            setUpiInput(member.upiId ?? "");
                          }}
                        >
                          {member.upiId ? "Edit UPI" : "Add UPI"}
                        </Button>
                      )}
                      {isAdmin && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={isBusy}
                              aria-label={`Manage ${member.name}`}
                            >
                              <MoreVertical className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => handleToggleRole(member)}
                            >
                              {member.role === "admin" ? (
                                <>
                                  <ShieldOff className="size-4" />
                                  <span>Make Member</span>
                                </>
                              ) : (
                                <>
                                  <Shield className="size-4" />
                                  <span>Make Admin</span>
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => openJoinDialog(member)}
                            >
                              <CalendarClock className="size-4" />
                              <span>Edit Join Date</span>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {isActive ? (
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => openLeaveDialog(member)}
                              >
                                <UserMinus className="size-4" />
                                <span>Mark as Left</span>
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onClick={() => handleReactivate(member)}
                              >
                                <RotateCcw className="size-4" />
                                <span>Reactivate</span>
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Mark as Left Dialog */}
      <Dialog
        open={Boolean(leaveTarget)}
        onOpenChange={(open) => {
          if (!open) setLeaveTarget(null);
        }}
      >
        <DialogContent>
          <form onSubmit={handleConfirmLeave} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Mark {leaveTarget?.name} as Left</DialogTitle>
              <DialogDescription>
                Choose when this member left the trip. Expenses recorded after
                this time will not include them automatically.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="leave-datetime">Left Date &amp; Time</Label>
              <Input
                id="leave-datetime"
                type="datetime-local"
                value={leaveDateTime}
                onChange={(e) => setLeaveDateTime(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLeaveTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={busyMemberId === leaveTarget?.id}
              >
                Confirm Left
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Join Date Dialog */}
      <Dialog
        open={Boolean(joinTarget)}
        onOpenChange={(open) => {
          if (!open) setJoinTarget(null);
        }}
      >
        <DialogContent>
          <form onSubmit={handleConfirmJoinDate} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                Edit Join Date for {joinTarget?.name}
              </DialogTitle>
              <DialogDescription>
                Adjust when this member joined the trip to control which
                time-based expenses apply to them.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="join-datetime">Joined Date &amp; Time</Label>
              <Input
                id="join-datetime"
                type="datetime-local"
                value={joinDateTime}
                onChange={(e) => setJoinDateTime(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setJoinTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busyMemberId === joinTarget?.id}
              >
                Save Join Date
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit UPI ID Dialog */}
      <Dialog
        open={upiTarget !== null}
        onOpenChange={(open) => {
          if (!open) setUpiTarget(null);
        }}
      >
        <DialogContent>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!upiTarget) return;
              setBusyMemberId(upiTarget.id);
              try {
                await onUpdateMember(upiTarget.id, {
                  upiId: upiInput.trim() || undefined,
                });
                toast.success(`UPI ID updated for ${upiTarget.name}`);
                setUpiTarget(null);
              } catch (err) {
                toast.error(
                  err instanceof Error ? err.message : "Failed to update UPI ID"
                );
              } finally {
                setBusyMemberId(null);
              }
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>UPI ID for {upiTarget?.name}</DialogTitle>
              <DialogDescription>
                Used to generate 1-tap UPI payment links and QR codes in the
                Settlement Plan.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="member-upi">UPI ID</Label>
              <Input
                id="member-upi"
                placeholder="e.g. name@okaxis"
                value={upiInput}
                onChange={(e) => setUpiInput(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setUpiTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busyMemberId === upiTarget?.id}
              >
                Save UPI ID
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
