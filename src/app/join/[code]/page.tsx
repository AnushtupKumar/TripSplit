"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Compass,
  Loader2,
  LogIn,
  MapPin,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { findTripByInviteCode, joinTripByCode } from "@/lib/data/trip-repository";
import {
  auth,
  ensureSignedIn,
  isFirebaseConfigured,
  signInWithGoogle,
} from "@/lib/firebase/config";
import type { Trip } from "@/types/trip";

function formatTripDates(startDate: string, endDate: string): string {
  if (!startDate && !endDate) return "Dates flexible";
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  };
  if (startDate && endDate) return `${fmt(startDate)} – ${fmt(endDate)}`;
  return fmt(startDate || endDate);
}

export default function JoinTripPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-4 bg-background">
          <Skeleton className="h-72 w-full max-w-md rounded-xl" />
        </div>
      }
    >
      <JoinTripContent />
    </React.Suspense>
  );
}

function JoinTripContent() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const rawCode = typeof params?.code === "string" ? decodeURIComponent(params.code) : "";
  const normalizedCode = rawCode.trim().toUpperCase();

  const [trip, setTrip] = React.useState<Trip | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [displayName, setDisplayName] = React.useState("");
  const [joining, setJoining] = React.useState(false);
  const [signingIn, setSigningIn] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        await ensureSignedIn();
        if (auth?.currentUser && !auth.currentUser.isAnonymous) {
          const name =
            auth.currentUser.displayName ||
            auth.currentUser.email?.split("@")[0] ||
            "";
          if (active && name) {
            setDisplayName((prev) => prev || name);
          }
        }
        if (!normalizedCode) {
          if (active) setTrip(null);
          return;
        }
        const found = await findTripByInviteCode(normalizedCode);
        if (active) {
          setTrip(found);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to look up invite code.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [normalizedCode]);

  async function handleGoogleSignIn() {
    if (!isFirebaseConfigured) return;
    setSigningIn(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        setDisplayName(user.name);
        toast.success(`Signed in as ${user.name}`);
      } else {
        toast.error("Google sign-in was cancelled or unavailable.");
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!trip) return;
    if (!displayName.trim()) {
      toast.error("Please enter your display name.");
      return;
    }

    setJoining(true);
    try {
      const { tripId, memberId } = await joinTripByCode(
        normalizedCode,
        displayName.trim()
      );
      try {
        window.localStorage.setItem(`tripsplit_member_${tripId}`, memberId);
      } catch {
        // Ignore storage errors
      }
      toast.success(`Welcome to ${trip.name}!`);
      router.push(`/trip/${tripId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not join this trip.");
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="sm" className="gap-1.5">
              <Link href="/">
                <ArrowLeft className="size-4" />
                Back to Hub
              </Link>
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Compass className="size-4" />
            </span>
            <span className="font-bold">TripSplit</span>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md">
          {loading ? (
            <Card>
              <CardHeader>
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </CardHeader>
              <CardContent className="space-y-4">
                <Skeleton className="h-20 w-full rounded-lg" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </CardContent>
            </Card>
          ) : error ? (
            <Card className="border-destructive/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-destructive">
                  <AlertCircle className="size-5" />
                  Unable to Load Invite
                </CardTitle>
                <CardDescription>{error}</CardDescription>
              </CardHeader>
              <CardFooter>
                <Button asChild variant="outline" className="w-full">
                  <Link href="/">Return to Trip Hub</Link>
                </Button>
              </CardFooter>
            </Card>
          ) : !trip ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertCircle className="size-5 text-amber-500" />
                  Invalid Invite Code
                </CardTitle>
                <CardDescription>
                  No trip was found matching code{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {normalizedCode || "—"}
                  </span>
                  . Double-check the code or ask the trip admin for a fresh invite link.
                </CardDescription>
              </CardHeader>
              <CardFooter className="flex gap-2">
                <Button asChild className="w-full">
                  <Link href="/">Back to Trip Hub</Link>
                </Button>
              </CardFooter>
            </Card>
          ) : (
            <Card className="shadow-md">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="secondary" className="font-mono">
                    Code: {trip.inviteCode}
                  </Badge>
                  <Badge variant={trip.status === "closed" ? "secondary" : "default"}>
                    {trip.status === "closed" ? "Closed" : "Active"}
                  </Badge>
                </div>
                <CardTitle className="pt-2 text-2xl">{trip.name}</CardTitle>
                <CardDescription>
                  You&apos;ve been invited to collaborate on routes and expenses.
                </CardDescription>
              </CardHeader>

              <form onSubmit={handleJoin}>
                <CardContent className="space-y-5">
                  {/* Trip Preview */}
                  <div className="rounded-lg border bg-muted/40 p-4 space-y-2.5 text-sm">
                    <div className="flex items-center gap-2 font-medium">
                      <MapPin className="size-4 text-primary shrink-0" />
                      <span>
                        {trip.origin || "Origin"} &rarr; {trip.destination || "Destination"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="size-3.5" />
                        {formatTripDates(trip.startDate, trip.endDate)}
                      </span>
                      <Badge variant="outline">{trip.baseCurrency}</Badge>
                    </div>
                  </div>

                  {/* Display Name */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="display-name">Your Display Name</Label>
                      {isFirebaseConfigured && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={handleGoogleSignIn}
                          disabled={signingIn}
                        >
                          {signingIn ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <LogIn className="size-3" />
                          )}
                          Use Google Name
                        </Button>
                      )}
                    </div>
                    <Input
                      id="display-name"
                      placeholder="e.g. Neha"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      autoFocus
                    />
                    <p className="text-xs text-muted-foreground">
                      Your join date and time will be recorded automatically so you only
                      split expenses from when you join.
                    </p>
                  </div>
                </CardContent>

                <CardFooter className="pt-2">
                  <Button type="submit" className="w-full gap-2" disabled={joining}>
                    {joining ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <UserPlus className="size-4" />
                    )}
                    Join Trip
                    <ArrowRight className="size-4" />
                  </Button>
                </CardFooter>
              </form>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}
