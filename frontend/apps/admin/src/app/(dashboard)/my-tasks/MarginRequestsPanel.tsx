"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Percent } from "lucide-react";
import {
  itineraryMarginRequestApi,
  marginRequestHref,
  MARGIN_REQUESTS_KEY,
  type ItineraryMarginRequest,
} from "@/lib/api/itineraryMarginRequestApi";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────────────────────
// Partner Inbound margin-change requests, shown at the top of My Tasks.
//
//   Super Admin : every pending request waiting on them (plus recent decisions).
//                 Clicking one opens the itinerary on that day with the Partner
//                 Inbound item expanded — setting the margin there closes it.
//   Everyone else: only the requests they sent, with their current status.
//
// Renders nothing when there is nothing to show (or if the request fails), so
// My Tasks looks exactly as before for anyone without margin requests.
// ─────────────────────────────────────────────────────────────────────────────

const fmtPct = (n: number) => `${Number(Number(n).toFixed(2))}%`;

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function statusBadge(r: ItineraryMarginRequest): { label: string; cls: string } {
  if (r.status === "pending") return { label: "Pending", cls: "bg-amber-50 text-amber-700" };
  if (r.status === "approved") {
    return { label: `Set to ${fmtPct(r.appliedMarginPct ?? r.requestedMarginPct)}`, cls: "bg-emerald-50 text-emerald-700" };
  }
  if (r.status === "declined") return { label: "Declined", cls: "bg-rose-50 text-rose-700" };
  return { label: "Replaced", cls: "bg-slate-100 text-slate-500" };
}

function RequestCard({ r, isSuperAdmin }: { r: ItineraryMarginRequest; isSuperAdmin: boolean }) {
  const badge = statusBadge(r);
  const pending = r.status === "pending";
  return (
    <Link
      href={marginRequestHref(r)}
      prefetch={false}
      className={cn(
        "flex gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-orange-300 hover:bg-orange-50/30",
        pending && isSuperAdmin ? "border-orange-300 bg-orange-50/40" : "border-border",
      )}
    >
      <Percent className={cn("mt-0.5 h-5 w-5 shrink-0", pending ? "text-amber-500" : "text-slate-400")} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-foreground">
            {isSuperAdmin
              ? `${r.requestedByName ?? "A team member"} requested a margin change`
              : "You requested a margin change"}
          </span>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", badge.cls)}>{badge.label}</span>
          {pending && isSuperAdmin && (
            <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              New
            </span>
          )}
        </div>

        <p className="mt-1 text-[13px] text-foreground/80">
          <span className="font-medium">{r.itineraryTitle ?? "Itinerary"}</span>
          {" · "}Day {r.dayNumber}
          {r.vendorName ? ` · ${r.vendorName}` : ""}
          {" · Partner Inbound"}
        </p>

        <p className="mt-1 text-[13px]">
          <span className="text-muted-foreground">Margin </span>
          <span className="font-semibold">{fmtPct(r.currentMarginPct)}</span>
          <span className="text-muted-foreground"> → </span>
          <span className="font-semibold text-orange-600">{fmtPct(r.requestedMarginPct)}</span>
        </p>

        {r.note && <p className="mt-1 line-clamp-2 text-[12.5px] italic text-muted-foreground">“{r.note}”</p>}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
          <span>Requested {timeAgo(r.createdAt)}</span>
          {!isSuperAdmin ? null : <span>By {r.requestedByName ?? "—"}</span>}
          {!pending && r.decidedByName && <span>Decided by {r.decidedByName}</span>}
          {pending && isSuperAdmin && (
            <span className="font-medium text-orange-600">Open day &amp; update margin &rsaquo;</span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function MarginRequestsPanel() {
  const isSuperAdmin = useIsSuperAdmin();
  const { data: requests = [] } = useQuery({
    queryKey: [...MARGIN_REQUESTS_KEY, "inbox"],
    queryFn: () => itineraryMarginRequestApi.inbox(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  if (requests.length === 0) return null;

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          {isSuperAdmin ? "Margin change requests" : "Your margin requests"}
        </h2>
        {pendingCount > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
            {pendingCount} pending
          </span>
        )}
      </div>
      <div className="space-y-2.5">
        {requests.map((r) => (
          <RequestCard key={r.id} r={r} isSuperAdmin={isSuperAdmin} />
        ))}
      </div>
    </section>
  );
}