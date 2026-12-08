"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Compass,
  Globe2,
  Loader2,
  LogIn,
  MapPin,
  Plus,
  Route,
  Scale,
  Sparkles,
  Ticket,
  Users,
  Wallet,
  Zap,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  createTrip,
  joinTripByCode,
  listRecentTrips,
  seedRajasthanDemoTrip,
} from "@/lib/data/trip-repository";
import { SUPPORTED_CURRENCY_LIST } from "@/lib/finance/currency";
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

export default function HomePage() {
  const router = useRouter();

  const [recentTrips, setRecentTrips] = React.useState<Trip[]>([]);
  const [loadingTrips, setLoadingTrips] = React.useState(true);
  const [googleUser, setGoogleUser] = React.useState<{
    uid: string;
    name: string;
    email?: string;
  } | null>(null);
  const [signingIn, setSigningIn] = React.useState(false);

  // Create trip dialog state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [tripName, setTripName] = React.useState("");
  const [origin, setOrigin] = React.useState("");
  const [destination, setDestination] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [baseCurrency, setBaseCurrency] = React.useState("INR");
  const [creatorName, setCreatorName] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  // Join via code state
  const [inviteCode, setInviteCode] = React.useState("");
  const [joinName, setJoinName] = React.useState("");
  const [joining, setJoining] = React.useState(false);

  // Demo launch state
  const [launchingDemo, setLaunchingDemo] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    async function init() {
      try {
        await ensureSignedIn();
        if (auth?.currentUser && !auth.currentUser.isAnonymous) {
          const name =
            auth.currentUser.displayName ||
            auth.currentUser.email?.split("@")[0] ||
            "Traveler";
          if (active) {
            setGoogleUser({
              uid: auth.currentUser.uid,
              name,
              email: auth.currentUser.email ?? undefined,
            });
            setCreatorName((prev) => prev || name);
            setJoinName((prev) => prev || name);
          }
        }
        const trips = await listRecentTrips();
        if (active) {
          setRecentTrips(trips);
        }
      } catch {
        // Ignore initial load errors; user can still create or launch demo.
      } finally {
        if (active) setLoadingTrips(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  async function handleGoogleSignIn() {
    if (!isFirebaseConfigured) {
      toast.info(
        "Running in Local Real-Time Sync mode. Add Firebase env vars to enable Google Sign-In."
      );
      return;
    }
    setSigningIn(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        setGoogleUser(user);
        setCreatorName((prev) => prev || user.name);
        setJoinName((prev) => prev || user.name);
        toast.success(`Signed in as ${user.name}`);
      } else {
        toast.error("Google sign-in was cancelled or unavailable.");
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!tripName.trim() || !origin.trim() || !destination.trim() || !creatorName.trim()) {
      toast.error("Please fill in trip name, origin, destination, and your name.");
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      toast.error("End date cannot be earlier than start date.");
      return;
    }

    setCreating(true);
    try {
      const { tripId, memberId } = await createTrip({
        name: tripName,
        origin,
        destination,
        startDate,
        endDate,
        baseCurrency,
        creatorName,
      });
      try {
        window.localStorage.setItem(`tripsplit_member_${tripId}`, memberId);
      } catch {
        // Ignore storage errors
      }
      toast.success("Trip created! Opening workspace...");
      setCreateOpen(false);
      router.push(`/trip/${tripId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create trip.");
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinViaCode(e: React.FormEvent) {
    e.preventDefault();
    const cleanedCode = inviteCode.trim().toUpperCase();
    if (!cleanedCode) {
      toast.error("Enter an invite code to join a trip.");
      return;
    }
    if (!joinName.trim()) {
      router.push(`/join/${encodeURIComponent(cleanedCode)}`);
      return;
    }

    setJoining(true);
    try {
      const { tripId, memberId } = await joinTripByCode(cleanedCode, joinName.trim());
      try {
        window.localStorage.setItem(`tripsplit_member_${tripId}`, memberId);
      } catch {
        // Ignore storage errors
      }
      toast.success("Joined trip!");
      router.push(`/trip/${tripId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not find trip for that code.");
    } finally {
      setJoining(false);
    }
  }

  async function handleLaunchDemo() {
    setLaunchingDemo(true);
    try {
      const demoTripId = await seedRajasthanDemoTrip(false);
      toast.success("Rajasthan Demo Trip ready!");
      router.push(`/trip/${demoTripId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to launch demo trip.");
    } finally {
      setLaunchingDemo(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Compass className="size-5" />
            </span>
            <div className="flex flex-col">
              <span className="text-lg leading-none font-bold">TripSplit</span>
              <span className="text-[11px] text-muted-foreground font-normal">
                Plan routes. Split fairly.
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Badge variant="secondary" className="hidden sm:inline-flex gap-1.5 font-normal">
              <span
                className={`size-2 rounded-full ${
                  isFirebaseConfigured ? "bg-emerald-500" : "bg-sky-500"
                }`}
              />
              {isFirebaseConfigured ? "Cloud Sync" : "Local Real-Time"}
            </Badge>

            {googleUser ? (
              <Badge variant="outline" className="gap-1.5 py-1 px-2.5">
                <Users className="size-3.5 text-primary" />
                <span className="max-w-[120px] truncate">{googleUser.name}</span>
              </Badge>
            ) : (
              isFirebaseConfigured && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                >
                  {signingIn ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <LogIn className="size-4" />
                  )}
                  <span className="hidden sm:inline">Sign in with Google</span>
                  <span className="sm:hidden">Sign in</span>
                </Button>
              )
            )}

            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b bg-gradient-to-b from-muted/40 via-background to-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7 space-y-6">
                <Badge variant="secondary" className="gap-1.5 px-3 py-1 text-xs font-medium">
                  <Sparkles className="size-3.5 text-primary" />
                  Collaborative Group Trip Planner &amp; Expense Settlement
                </Badge>

                <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl lg:leading-[1.1]">
                  Multi-stop group trips,{" "}
                  <span className="text-primary">fair splits</span> for every joiner.
                </h1>

                <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
                  Build interactive routes together, log multi-currency expenses with
                  late-joiner and fixed-advance rules, and settle up in the fewest
                  possible transfers.
                </p>

                {/* Primary Hero Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Dialog
                    open={createOpen}
                    onOpenChange={(open) => {
                      if (open && !startDate && !endDate) {
                        const today = new Date();
                        const end = new Date(today);
                        end.setDate(today.getDate() + 4);
                        setStartDate(today.toISOString().slice(0, 10));
                        setEndDate(end.toISOString().slice(0, 10));
                      }
                      setCreateOpen(open);
                    }}
                  >
                    <DialogTrigger asChild>
                      <Button size="lg" className="gap-2 shadow-sm">
                        <Plus className="size-4" />
                        Create a Trip
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-lg">
                      <form onSubmit={handleCreateTrip} className="space-y-4">
                        <DialogHeader>
                          <DialogTitle>Create a New Group Trip</DialogTitle>
                          <DialogDescription>
                            Set up your itinerary and base currency. You will get an invite
                            code to share with friends immediately.
                          </DialogDescription>
                        </DialogHeader>

                        <div className="grid gap-4 py-1">
                          <div className="grid gap-2">
                            <Label htmlFor="trip-name">Trip Name</Label>
                            <Input
                              id="trip-name"
                              placeholder="e.g. Spiti Valley Roadtrip"
                              value={tripName}
                              onChange={(e) => setTripName(e.target.value)}
                              required
                            />
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="grid gap-2">
                              <Label htmlFor="trip-origin">Origin</Label>
                              <Input
                                id="trip-origin"
                                placeholder="e.g. Delhi"
                                value={origin}
                                onChange={(e) => setOrigin(e.target.value)}
                                required
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label htmlFor="trip-destination">Destination</Label>
                              <Input
                                id="trip-destination"
                                placeholder="e.g. Kaza"
                                value={destination}
                                onChange={(e) => setDestination(e.target.value)}
                                required
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="grid gap-2">
                              <Label htmlFor="trip-start">Start Date</Label>
                              <Input
                                id="trip-start"
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                required
                              />
                            </div>
                            <div className="grid gap-2">
                              <Label htmlFor="trip-end">End Date</Label>
                              <Input
                                id="trip-end"
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                required
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="grid gap-2">
                              <Label htmlFor="trip-currency">Base Currency</Label>
                              <Select value={baseCurrency} onValueChange={setBaseCurrency}>
                                <SelectTrigger id="trip-currency" className="w-full">
                                  <SelectValue placeholder="Select currency" />
                                </SelectTrigger>
                                <SelectContent>
                                  {SUPPORTED_CURRENCY_LIST.map((curr) => (
                                    <SelectItem key={curr.code} value={curr.code}>
                                      {curr.symbol} {curr.code} — {curr.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="grid gap-2">
                              <Label htmlFor="creator-name">Your Name</Label>
                              <Input
                                id="creator-name"
                                placeholder="e.g. Aman"
                                value={creatorName}
                                onChange={(e) => setCreatorName(e.target.value)}
                                required
                              />
                            </div>
                          </div>
                        </div>

                        <DialogFooter>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCreateOpen(false)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" disabled={creating}>
                            {creating && <Loader2 className="size-4 animate-spin" />}
                            Create Trip
                          </Button>
                        </DialogFooter>
                      </form>
                    </DialogContent>
                  </Dialog>

                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={handleLaunchDemo}
                    disabled={launchingDemo}
                    className="gap-2 border border-primary/20"
                  >
                    {launchingDemo ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Sparkles className="size-4 text-primary" />
                    )}
                    Launch Rajasthan Demo Trip
                  </Button>
                </div>
              </div>

              {/* Join via Code Card */}
              <div className="lg:col-span-5">
                <Card className="border-primary/15 shadow-md">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Ticket className="size-5 text-primary" />
                      Join an Existing Trip
                    </CardTitle>
                    <CardDescription>
                      Have a 6-character invite code (or try{" "}
                      <button
                        type="button"
                        onClick={() => setInviteCode("RAJASTHAN")}
                        className="font-mono font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        RAJASTHAN
                      </button>
                      )? Enter it below.
                    </CardDescription>
                  </CardHeader>
                  <form onSubmit={handleJoinViaCode}>
                    <CardContent className="space-y-3">
                      <div className="grid gap-1.5">
                        <Label htmlFor="invite-code">Invite Code</Label>
                        <Input
                          id="invite-code"
                          placeholder="e.g. X7K9P2"
                          value={inviteCode}
                          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                          maxLength={16}
                          className="font-mono uppercase tracking-wider"
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="join-name">
                          Your Name{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            (optional — or enter on next step)
                          </span>
                        </Label>
                        <Input
                          id="join-name"
                          placeholder="e.g. Neha"
                          value={joinName}
                          onChange={(e) => setJoinName(e.target.value)}
                        />
                      </div>
                    </CardContent>
                    <CardFooter className="pt-2">
                      <Button type="submit" className="w-full gap-2" disabled={joining}>
                        {joining ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <ArrowRight className="size-4" />
                        )}
                        {joinName.trim() ? "Join Trip Now" : "Continue to Trip Preview"}
                      </Button>
                    </CardFooter>
                  </form>
                </Card>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="bg-card/60">
              <CardHeader className="pb-2">
                <Route className="size-5 text-primary mb-1" />
                <CardTitle className="text-base">Multi-Stop Routes</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Plan origin-to-destination stops, insert detours between stops, pick travel
                modes, and view on an interactive map.
              </CardContent>
            </Card>

            <Card className="bg-card/60">
              <CardHeader className="pb-2">
                <Scale className="size-5 text-primary mb-1" />
                <CardTitle className="text-base">Late-Joiner Fairness</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Automatically excludes members who hadn&apos;t joined yet or already left,
                plus fixed-advance overrides.
              </CardContent>
            </Card>

            <Card className="bg-card/60">
              <CardHeader className="pb-2">
                <Wallet className="size-5 text-primary mb-1" />
                <CardTitle className="text-base">Minimized Settlements</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Greedy cash-flow matching reduces N-person IOUs to the minimum number of
                exact transfers with WhatsApp &amp; CSV export.
              </CardContent>
            </Card>

            <Card className="bg-card/60">
              <CardHeader className="pb-2">
                <Zap className="size-5 text-primary mb-1" />
                <CardTitle className="text-base">Real-Time Sync</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Live updates via Firebase Firestore or zero-config local BroadcastChannel
                sync across tabs with multi-currency support.
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Recent Trips Grid */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold tracking-tight">Recent Trips</h2>
              <p className="text-sm text-muted-foreground">
                Jump back into an active itinerary or review a settled trip.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              New Trip
            </Button>
          </div>

          {loadingTrips ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Card key={i}>
                  <CardHeader>
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : recentTrips.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <Globe2 className="size-10 text-muted-foreground/60 mb-3" />
                <h3 className="font-semibold text-base">No trips yet</h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  Create your first group trip or launch the pre-populated Rajasthan Demo
                  Trip to explore routes, late-joiner splits, and settlement charts.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button onClick={() => setCreateOpen(true)} className="gap-1.5">
                    <Plus className="size-4" />
                    Create a Trip
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleLaunchDemo}
                    disabled={launchingDemo}
                    className="gap-1.5"
                  >
                    <Sparkles className="size-4 text-primary" />
                    Launch Rajasthan Demo
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentTrips.map((trip) => (
                <Card
                  key={trip.id}
                  className="group flex flex-col justify-between transition-shadow hover:shadow-md"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base leading-snug line-clamp-1">
                        {trip.name}
                      </CardTitle>
                      <Badge
                        variant={trip.status === "closed" ? "secondary" : "default"}
                        className="shrink-0 capitalize"
                      >
                        {trip.status}
                      </Badge>
                    </div>
                    <CardDescription className="flex items-center gap-1.5 text-xs">
                      <MapPin className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">
                        {trip.origin || "Origin"} &rarr; {trip.destination || "Destination"}
                      </span>
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-2 pb-4 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>{formatTripDates(trip.startDate, trip.endDate)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono text-[11px] bg-muted px-2 py-0.5 rounded">
                        Code: {trip.inviteCode}
                      </span>
                      <Badge variant="outline" className="text-[11px]">
                        {trip.baseCurrency}
                      </Badge>
                    </div>
                  </CardContent>

                  <CardFooter className="pt-0">
                    <Button asChild variant="outline" className="w-full gap-2">
                      <Link href={`/trip/${trip.id}`}>
                        Open Trip
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
