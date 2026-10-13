"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  PackageSearch,
  Route,
  CalendarCheck,
  ArrowRight,
  MapPin,
  Users,
  Trophy,
  Crown,
  Plus,
  Sparkles,
  Compass,
  CalendarDays,
  Clock,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { Can } from "@/components/can";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api/client";
import { vendorApi } from "@/lib/api/vendorApi";
import { serviceApi } from "@/lib/api/serviceApi";
import { itineraryApi, type Itinerary } from "@/lib/api/itineraryApi";
import { bookingApi, type Booking, type BookingStatus } from "@/lib/api/bookingApi";
import { itineraryCommentApi } from "@/lib/api/itineraryCommentApi";
import { notificationsApi } from "@/lib/api/notificationsApi";
import { categoryForType, isTaskNotificationType } from "@/lib/notifications/categories";
import { MyFollowUpsWidget } from "@/app/(dashboard)/crm/components/MyFollowUpsWidget";
import { RemindersSummaryCard } from "@/app/(dashboard)/crm/components/RemindersSummaryCard";
import { ItineraryRequestsWidget } from "./components/ItineraryRequestsWidget";
import { RecentCommentsWidget } from "./components/RecentCommentsWidget";
import { TaskUpdatesWidget } from "./components/TaskUpdatesWidget";

// ── Status style maps (kept in sync with the itinerary & bookings pages) ──────

const ITINERARY_STATUS_STYLES: Record<Itinerary["status"], string> = {
  draft: "bg-slate-100 text-slate-500 border-slate-200",
  confirmed: "bg-sky-50 text-sky-600 border-sky-200",
  cancelled: "bg-rose-50 text-rose-500 border-rose-200",
};

const BOOKING_STATUS_STYLES: Record<BookingStatus, string> = {
  draft: "bg-slate-100 text-slate-500 border-slate-200",
  tentative: "bg-amber-50 text-amber-600 border-amber-200",
  confirmed: "bg-sky-50 text-sky-600 border-sky-200",
  partially_paid: "bg-violet-50 text-violet-600 border-violet-200",
  fully_paid: "bg-emerald-50 text-emerald-600 border-emerald-200",
  in_progress: "bg-blue-50 text-blue-600 border-blue-200",
  completed: "bg-slate-100 text-slate-600 border-slate-200",
  cancelled: "bg-rose-50 text-rose-500 border-rose-200",
};

// ── Small helpers ──────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function timeAgo(d: string | null | undefined) {
  if (!d) return "—";
  const diffMs = Date.now() - new Date(d).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(d);
}

function initials(first?: string, last?: string) {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "?";
}

interface UserLite {
  id: string;
  firstName: string;
  lastName: string;
}

// ── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  href,
  icon: Icon,
  accent,
  loading,
}: {
  label: string;
  value: number | string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  loading?: boolean;
}) {
  return (
    <Link
      href={href}
      className="card-enter group relative overflow-hidden rounded-2xl border border-border/80 bg-card p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5"
    >
      <div
        className={cn(
          "absolute -right-4 -top-4 h-24 w-24 rounded-full blur-2xl opacity-20",
          accent,
        )}
      />
      <div className="relative z-10 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
          <div className="mt-3 text-3xl font-bold tabular-nums">
            {loading ? (
              <span className="inline-block h-8 w-14 animate-pulse rounded-md bg-muted" />
            ) : (
              value
            )}
          </div>
        </div>
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm",
            accent,
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <div className="relative z-10 mt-4 flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
        View all
        <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
      </div>
    </Link>
  );
}

// ── Section shell ────────────────────────────────────────────────────────────

function SectionCard({
  title,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: { label: string; href: string };
  children: React.ReactNode;
}) {
  return (
    <div className="card-enter overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <div className="flex items-center justify-between border-b border-border/70 bg-muted/20 px-5 py-4">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        </div>
        {action && (
          <Link
            href={action.href}
            className="flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
          >
            {action.label}
            <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function EmptyRow({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <Compass className="h-8 w-8 text-muted-foreground/40" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-14 w-full animate-pulse rounded-xl bg-muted/60" />
      ))}
    </div>
  );
}

// ── Quick action ─────────────────────────────────────────────────────────────

function QuickAction({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-xl border border-border/80 bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition-all hover:-translate-y-px hover:border-primary/40 hover:shadow-md"
    >
      <Icon className="h-4 w-4 text-primary" />
      {label}
    </Link>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { user, isSuperAdmin, hasPermission, hasRole, hasHydrated } = useAuth();
  // Mirrors RecentCommentsWidget's own role check exactly — this file only
  // uses it to decide widget placement (top vs. bottom), so it must agree
  // with what the widget itself actually renders, or the two could disagree
  // on whether there's "something to show."
  const isAdminRole = hasHydrated && (isSuperAdmin || hasRole("admin"));

  // ── Core lists (scoped server-side to the logged-in user for non-admins) ──
  const canViewItineraries = hasPermission("itinerary.view") || isSuperAdmin;
  const canViewBookings = hasPermission("bookings.view") || isSuperAdmin;
  const canViewVendors = hasPermission("vendors.view") || isSuperAdmin;
  const canViewServices = hasPermission("services.view") || isSuperAdmin;

  const { data: itineraries = [], isLoading: loadingItineraries } = useQuery({
    queryKey: ["dashboard", "itineraries"],
    queryFn: () => itineraryApi.list(),
    enabled: canViewItineraries,
    staleTime: 60_000,
  });

  const { data: itineraryStats = [] } = useQuery({
    queryKey: ["dashboard", "itinerary-stats"],
    queryFn: () => itineraryApi.stats(),
    enabled: canViewItineraries,
    staleTime: 60_000,
  });

  const { data: bookingsPage, isLoading: loadingBookings } = useQuery({
    queryKey: ["dashboard", "bookings", "recent"],
    queryFn: () => bookingApi.list({ limit: 8, page: 1 }),
    enabled: canViewBookings,
    staleTime: 60_000,
  });

  const { data: vendorsPage } = useQuery({
    queryKey: ["dashboard", "vendors", "count"],
    queryFn: () => vendorApi.list(),
    enabled: canViewVendors,
    staleTime: 60_000,
  });

  const { data: servicesPage } = useQuery({
    queryKey: ["dashboard", "services", "count"],
    queryFn: () => serviceApi.list(),
    enabled: canViewServices,
    staleTime: 60_000,
  });

  // ── Super-admin-only aggregates ────────────────────────────────────────────
  const { data: allBookings = [], isLoading: loadingAllBookings } = useQuery({
    queryKey: ["dashboard", "bookings", "all-for-leaderboard"],
    queryFn: () => bookingApi.list({ limit: 300, page: 1 }).then((r) => r.data),
    enabled: isSuperAdmin,
    staleTime: 60_000,
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ["dashboard", "users"],
    queryFn: () => apiClient.get<UserLite[]>("/users").then((r) => r.data),
    enabled: isSuperAdmin,
    staleTime: 5 * 60_000,
  });

  // ── Placement-only queries for the Verify & Lock / Recent Comments widgets ──
  // Same queryKey + queryFn each widget uses internally (ItineraryRequestsWidget,
  // RecentCommentsWidget), so react-query dedupes this into the same cached
  // request rather than firing a second network call — this is purely to
  // learn "is there anything to show" up here so we can decide whether the
  // widget belongs at the top (something needs attention) or the bottom
  // (nothing does, so don't push it above content people actually use).
  // While the result is still loading we optimistically keep it up top to
  // avoid a jarring bottom→top jump once data arrives; if it turns out to be
  // empty it settles to the bottom on the next render.
  const { data: lockRequests = [], isLoading: loadingLockRequests } = useQuery({
    queryKey: ["itinerary-lock-requests"],
    queryFn: () => itineraryCommentApi.listLockRequests(10),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  // hasHydrated guard: server and the client's first paint both always see
  // false here (query state hasn't had a chance to diverge yet), so the
  // widget's absence/position matches on both sides. It flips to the real
  // value on the next client render, same pattern as the "Welcome back"
  // greeting below — without this, whichever side's query happens to
  // resolve/cache faster can flip this boolean before the other side does,
  // shifting ItineraryRequestsWidget/RecentCommentsWidget in or out of the
  // tree and corrupting hydration for every sibling after them.
  const hasLockRequests = hasHydrated && (loadingLockRequests || lockRequests.length > 0);

  const { data: bellNotifications = [], isLoading: loadingBellNotifications } = useQuery({
    queryKey: isAdminRole ? ["notifications", "admin-all"] : ["notifications", "bell"],
    queryFn: () => (isAdminRole ? notificationsApi.listAllForAdmin(30) : notificationsApi.list(30)),
    enabled: hasHydrated,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const hasComments =
    hasHydrated &&
    (loadingBellNotifications ||
      bellNotifications.some((n) => categoryForType(n.type) === "comments" && !isTaskNotificationType(n.type)));

  const itineraryTotal = itineraryStats.reduce((sum, s) => sum + s.count, 0);
  const bookingsTotal = bookingsPage?.meta.total ?? 0;
  const vendorsTotal = vendorsPage?.total ?? 0;
  const servicesTotal = servicesPage?.total ?? 0;

  const myItineraries = useMemo(() => {
    if (!itineraries.length) return [];
    const mine = user
      ? itineraries.filter((it) => it.createdBy === user.id)
      : itineraries;
    // Fall back to the full (already server-scoped) list if nothing matched
    // by id — e.g. legacy rows created before createdBy was tracked.
    const source = mine.length > 0 || isSuperAdmin ? mine : itineraries;
    return [...source]
      .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
      .slice(0, 6);
  }, [itineraries, user, isSuperAdmin]);

  const recentBookings = bookingsPage?.data ?? [];

  // ── Most booked itineraries (super admin) ──────────────────────────────────
  const mostBookedItineraries = useMemo(() => {
    if (!allBookings.length) return [];
    const counts = new Map<
      string,
      { itineraryId: string; title: string; destination: string; count: number }
    >();
    for (const b of allBookings) {
      const existing = counts.get(b.itineraryId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(b.itineraryId, {
          itineraryId: b.itineraryId,
          title: b.itineraryTitle || "Untitled itinerary",
          destination: b.destination || "—",
          count: 1,
        });
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  }, [allBookings]);

  // ── Top itineraries by user — who's creating the most itineraries ─────────
  const topCreators = useMemo(() => {
    if (!itineraries.length) return [];
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const counts = new Map<string, number>();
    for (const it of itineraries) {
      if (!it.createdBy) continue;
      counts.set(it.createdBy, (counts.get(it.createdBy) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([userId, count]) => {
        const u = userMap.get(userId);
        return {
          userId,
          name: u ? `${u.firstName} ${u.lastName}`.trim() : "Unknown user",
          firstName: u?.firstName,
          lastName: u?.lastName,
          count,
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [itineraries, allUsers]);

  const maxBookedCount = mostBookedItineraries[0]?.count ?? 1;
  const maxCreatorCount = topCreators[0]?.count ?? 1;

  return (
    <div className="page-enter mx-auto w-full max-w-[1600px] space-y-8 overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Verify & Lock requests — surfaced first, before any other dashboard
          content, but only while there's actually something pending/to
          review. When there's nothing here, it drops to the bottom instead
          of taking the most prominent spot on the page for an empty state. */}
      {hasLockRequests && <ItineraryRequestsWidget />}

      {/* Recent comment activity — same "only when there's something to see"
          rule as the widget above. */}
      {hasComments && <RecentCommentsWidget />}

      {/* Task updates — assigned to you, replies, resolved and every status change on a task you
          created or are assigned to. Renders nothing until there is something to show. */}
      <TaskUpdatesWidget />

      {/* Page Header */}
      <div className="flex flex-col gap-5 border-b border-border/70 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {/* Render "Dashboard" until the client has rehydrated auth state —
                server always renders this too, so the first client paint matches
                and we avoid a hydration mismatch. Swaps to the personalized
                greeting on the next render once hasHydrated flips to true. */}
            {hasHydrated && user ? `Welcome back, ${user.firstName}` : "Dashboard"}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {hasHydrated && isSuperAdmin
              ? "Here's how the whole office is doing today."
              : "Here's what's on your plate today."}
          </p>
        </div>

        {/* Quick actions */}
        <div className="flex flex-wrap gap-2.5">
          <Can permission="itinerary.create">
            <QuickAction href="/itinerary" label="New Itinerary" icon={Plus} />
          </Can>
          <Can permission="bookings.create">
            <QuickAction href="/bookings/new" label="New Booking" icon={Plus} />
          </Can>
          <Can permission="vendors.create">
            <QuickAction href="/vendors/add" label="New Vendor" icon={Plus} />
          </Can>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Can permission="vendors.view">
          <StatCard
            label="Vendors"
            value={vendorsTotal}
            href="/vendors/vendor-master"
            icon={Building2}
            accent="bg-indigo-600"
          />
        </Can>
        <Can permission="services.view">
          <StatCard
            label="Services"
            value={servicesTotal}
            href="/services"
            icon={PackageSearch}
            accent="bg-amber-500"
          />
        </Can>
        <Can permission="itinerary.view">
          <StatCard
            label="Itineraries"
            value={itineraryTotal}
            href="/itinerary/all"
            icon={Route}
            accent="bg-emerald-500"
            loading={loadingItineraries}
          />
        </Can>
        <Can permission="bookings.view">
          <StatCard
            label="Bookings"
            value={bookingsTotal}
            href="/bookings"
            icon={CalendarCheck}
            accent="bg-sky-500"
            loading={loadingBookings}
          />
        </Can>
      </div>

      {/* Itinerary status breakdown */}
      <Can permission="itinerary.view">
        {itineraryStats.length > 0 && (
          <div className="card-enter flex flex-wrap items-center gap-3 rounded-2xl border border-border/80 bg-card px-5 py-4 shadow-sm">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Itinerary pipeline
            </span>
            {itineraryStats.map((s) => (
              <Badge
                key={s.status}
                variant="outline"
                className={cn(
                  "capitalize",
                  ITINERARY_STATUS_STYLES[s.status as Itinerary["status"]] ??
                    "bg-muted text-muted-foreground",
                )}
              >
                {s.status}
                <span className="ml-1 font-bold">{s.count}</span>
              </Badge>
            ))}
          </div>
        )}
      </Can>

      {/* Main content: itineraries + bookings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* My / recent itineraries */}
        <div className="lg:col-span-2">
          <Can permission="itinerary.view">
            <SectionCard
              title={hasHydrated && isSuperAdmin ? "Recent Itineraries" : "My Itineraries"}
              icon={Route}
              action={{ label: "View all", href: "/itinerary/all" }}
            >
              {loadingItineraries ? (
                <RowSkeleton />
              ) : myItineraries.length === 0 ? (
                <EmptyRow label="No itineraries yet — create your first one." />
              ) : (
                <div className="space-y-2">
                  {myItineraries.map((it) => (
                    <Link
                      key={it.id}
                      href={`/itinerary/plan/${it.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-3 transition-colors hover:border-border hover:bg-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {it.title || "Untitled itinerary"}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {it.destination || "—"}
                          </span>
                          <span className="flex items-center gap-1">
                            <CalendarDays className="h-3 w-3" />
                            {fmtDate(it.startDate)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Updated {timeAgo(it.updatedAt)}
                          </span>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn("shrink-0 capitalize", ITINERARY_STATUS_STYLES[it.status])}
                      >
                        {it.status}
                      </Badge>
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>
          </Can>
        </div>

        {/* Recent bookings */}
        <div>
          <Can permission="bookings.view">
            <SectionCard
              title="Recent Bookings"
              icon={CalendarCheck}
              action={{ label: "View all", href: "/bookings" }}
            >
              {loadingBookings ? (
                <RowSkeleton />
              ) : recentBookings.length === 0 ? (
                <EmptyRow label="No bookings yet." />
              ) : (
                <div className="space-y-2">
                  {recentBookings.map((b: Booking) => (
                    <Link
                      key={b.id}
                      href={`/bookings/${b.id}`}
                      className="block rounded-xl border border-transparent px-3 py-3 transition-colors hover:border-border hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {b.bookingNumber}
                        </p>
                        <Badge
                          variant="outline"
                          className={cn("shrink-0 capitalize", BOOKING_STATUS_STYLES[b.status])}
                        >
                          {b.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {b.itineraryTitle || "—"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Departs {fmtDate(b.departureDate)}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>
          </Can>
        </div>
      </div>

      {/* My Follow-ups — due/overdue CRM tasks for the current user */}
      <MyFollowUpsWidget />

      {/* Phase 5, item 4 — upcoming CRM reminders (follow-ups, expiring quotations, expiring documents).
          Hidden entirely while there are no reminders. */}
      <RemindersSummaryCard hideWhenEmpty />

      {/* ── Super admin: office-wide leaderboards ───────────────────────────── */}
      {/* hasHydrated guard: never render this on the server or the client's
          first paint (both always see isSuperAdmin=false pre-hydration), so
          the DOM tree matches until auth state is confirmed client-side. */}
      {hasHydrated && isSuperAdmin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <SectionCard title="Most Booked Itineraries" icon={Trophy}>
            {loadingAllBookings ? (
              <RowSkeleton />
            ) : mostBookedItineraries.length === 0 ? (
              <EmptyRow label="No bookings yet to rank." />
            ) : (
              <div className="space-y-4">
                {mostBookedItineraries.map((row, idx) => (
                  <div key={row.itineraryId} className="flex items-center gap-3">
                    <div
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                        idx === 0
                          ? "bg-amber-100 text-amber-700"
                          : idx === 1
                            ? "bg-slate-200 text-slate-600"
                            : idx === 2
                              ? "bg-orange-100 text-orange-700"
                              : "bg-muted text-muted-foreground",
                      )}
                    >
                      {idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {row.title}
                        </p>
                        <span className="shrink-0 text-xs font-bold text-foreground">
                          {row.count} booking{row.count !== 1 ? "s" : ""}
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{row.destination}</p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.max((row.count / maxBookedCount) * 100, 6)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Top Itineraries by User" icon={Crown}>
            {loadingItineraries ? (
              <RowSkeleton />
            ) : topCreators.length === 0 ? (
              <EmptyRow label="No itinerary activity yet." />
            ) : (
              <div className="space-y-4">
                {topCreators.map((row, idx) => (
                  <div key={row.userId} className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {row.firstName || row.lastName ? (
                        initials(row.firstName, row.lastName)
                      ) : (
                        <Users className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {row.name}
                        </p>
                        <span className="shrink-0 text-xs font-bold text-foreground">
                          {row.count} itinerar{row.count !== 1 ? "ies" : "y"}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${Math.max((row.count / maxCreatorCount) * 100, 6)}%` }}
                        />
                      </div>
                    </div>
                    {idx === 0 && <Sparkles className="h-4 w-4 shrink-0 text-amber-500" />}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* Empty-state fallback: when there's nothing pending/new, these two
          widgets still render (they're useful once there IS something to
          see) — just tucked down here at the bottom instead of the top. */}
      {!hasLockRequests && <ItineraryRequestsWidget />}
      {!hasComments && <RecentCommentsWidget />}
    </div>
  );
}