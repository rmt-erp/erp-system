"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Search, MapPin, Users, CalendarDays, ClipboardList, Lock,
  CheckSquare, Square, ArrowRight, Layers,
} from "lucide-react";
import { itineraryApi, Itinerary } from "@/lib/api/itineraryApi";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

// ─────────────────────────────────────────────────────────────────────────────
// /bookings/new — itinerary / costing-package picker
//
// Entry point when the office starts a booking from the Bookings module
// itself (as opposed to clicking "Proceed to Booking" from an itinerary's
// plan/pricing page, which already knows the itinerary and skips straight to
// /bookings/new/[itineraryId]). This page lets the user search for and
// select one OR MORE verified & locked itinerary costing packages — e.g. an
// "International Arrival Package", a "Cooking Course" and an "Annapurna
// Poonhill Trek" package prepared separately — and combine them into one
// complete booking. Selecting exactly one package behaves exactly like
// before (single-itinerary booking); selecting two or more forwards to the
// same creation flow with every selected package's id, comma-joined, in the
// route — see /bookings/new/[itineraryId]/page.tsx for how it combines them.
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_BADGE: Record<Itinerary["status"], string> = {
  draft: "bg-slate-100 text-slate-500",
  confirmed: "bg-emerald-50 text-emerald-600 border border-emerald-200",
  cancelled: "bg-rose-50 text-rose-500 border border-rose-200",
};

export default function SelectItineraryForBookingPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [itineraries, setItineraries] = useState<Itinerary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selected costing packages, keyed by itinerary id. A Map (not a Set)
  // keeps the itinerary object handy so the footer summary bar can show
  // titles without a second lookup, and preserves selection order — the
  // order the office picked packages in is the order their days end up in
  // once combined.
  const [selected, setSelected] = useState<Map<string, Itinerary>>(new Map());

  useEffect(() => {
    const handle = setTimeout(() => {
      setLoading(true);
      // A booking can only be created from an itinerary that's been
      // "Verified & Locked" by an HOD (admin / sales manager / super
      // admin) — isLocked: true keeps drafts and not-yet-verified
      // itineraries out of this picker entirely (see also the server-side
      // guard in BookingsService#createFromItinerary, which rejects the
      // create call even if a stale/unfiltered id is posted directly).
      itineraryApi
        .list({ isLocked: true, ...(search.trim() ? { search: search.trim() } : {}) })
        .then((data) => {
          setItineraries(data);
          setError(null);
        })
        .catch((e: any) => setError(e?.message ?? "Failed to load itineraries"))
        .finally(() => setLoading(false));
    }, 300); // debounce search input

    return () => clearTimeout(handle);
  }, [search]);

  function toggle(it: Itinerary) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(it.id)) next.delete(it.id);
      else next.set(it.id, it);
      return next;
    });
  }

  function handleContinue() {
    if (!selected.size) return;
    const ids = Array.from(selected.keys());
    // A single selection keeps the exact same URL shape as before
    // (/bookings/new/[itineraryId]) — comma-joining is only needed once
    // there's more than one package to combine.
    router.push(`/bookings/new/${ids.join(",")}`);
  }

  const selectedCount = selected.size;

  return (
    <Can
      permission="bookings.create"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="create a booking" />
        </div>
      }
    >
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-5">
        <div className="max-w-4xl mx-auto flex items-center gap-4">
          <Link
            href="/bookings"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg px-3 py-2 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">New Booking</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Select one or more itinerary costing packages to book — e.g. an International
              Arrival Package, a Cooking Course and a Trek package combined into one booking.
              Only itineraries that have been Verified &amp; Locked are shown here.
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-6 space-y-5">
        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search itineraries by title or destination…"
            className="w-full pl-9 h-10 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:border-slate-400"
          />
        </div>

        {/* List */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-16 flex items-center justify-center">
              <div className="space-y-3 text-center">
                <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-400">Loading itineraries…</p>
              </div>
            </div>
          ) : error ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-rose-500">{error}</p>
            </div>
          ) : !itineraries.length ? (
            <div className="py-20 text-center">
              <ClipboardList className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-500">No verified &amp; locked itineraries found</p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                {search
                  ? "Try a different search term"
                  : "An itinerary must be reviewed and Verified & Locked by an admin, sales manager or super admin before it can be booked"}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {itineraries.map((it) => {
                const isSelected = selected.has(it.id);
                return (
                  <button
                    key={it.id}
                    onClick={() => toggle(it)}
                    className={`w-full flex items-center gap-3 px-5 py-4 text-left transition-colors group ${
                      isSelected ? "bg-blue-50/60 hover:bg-blue-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="shrink-0 mt-0.5">
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-blue-600" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300 group-hover:text-slate-400" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-slate-900 text-sm truncate">{it.title}</p>
                          <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[it.status]}`}>
                            {it.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-500">
                          {it.destination && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-300" /> {it.destination}
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <CalendarDays className="w-3 h-3 text-slate-300" /> {it.numberOfDays} days
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="w-3 h-3 text-slate-300" /> {it.groupSize} pax
                          </span>
                        </div>
                      </div>
                      {isSelected && (
                        <span className="shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                          {Array.from(selected.keys()).indexOf(it.id) + 1}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Sticky selection footer ─────────────────────────────────────
          Only shows once at least one package is picked; stays out of the
          way otherwise so single-package bookings feel exactly as quick as
          before (pick one, hit Continue). */}
      {selectedCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] z-30">
          <div className="max-w-4xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4 text-blue-600" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">
                  {selectedCount} package{selectedCount !== 1 ? "s" : ""} selected
                </p>
                <p className="text-xs text-slate-400 truncate max-w-md">
                  {Array.from(selected.values()).map((it) => it.title).join(" + ")}
                </p>
              </div>
            </div>
            <button
              onClick={handleContinue}
              className="shrink-0 inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
    </Can>
  );
}