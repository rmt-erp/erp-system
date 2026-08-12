"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Search, MapPin, Users, CalendarDays, ChevronRight, ClipboardList,
} from "lucide-react";
import { itineraryApi, Itinerary } from "@/lib/api/itineraryApi";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

// ─────────────────────────────────────────────────────────────────────────────
// /bookings/new — itinerary picker
//
// Entry point when the office starts a booking from the Bookings module
// itself (as opposed to clicking "Proceed to Booking" from an itinerary's
// plan/pricing page, which already knows the itinerary and skips straight to
// /bookings/new/[itineraryId]). This page just lets the user search for and
// select the itinerary, then forwards to the same creation flow.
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

  useEffect(() => {
    const handle = setTimeout(() => {
      setLoading(true);
      itineraryApi
        .list(search.trim() ? { search: search.trim() } : undefined)
        .then((data) => {
          setItineraries(data);
          setError(null);
        })
        .catch((e: any) => setError(e?.message ?? "Failed to load itineraries"))
        .finally(() => setLoading(false));
    }, 300); // debounce search input

    return () => clearTimeout(handle);
  }, [search]);

  return (
    <Can
      permission="bookings.create"
      fallback={
        <div className="flex min-h-screen items-center justify-center p-8 bg-slate-50">
          <AccessDeniedFallback mode="inline" action="create a booking" />
        </div>
      }
    >
    <div className="min-h-screen bg-slate-50">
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
              Select the itinerary you want to create this booking from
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
              <p className="text-sm font-medium text-slate-500">No itineraries found</p>
              <p className="text-xs text-slate-400 mt-1">
                {search ? "Try a different search term" : "Create an itinerary first to book it"}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {itineraries.map((it) => (
                <button
                  key={it.id}
                  onClick={() => router.push(`/bookings/new/${it.id}`)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50 transition-colors group"
                >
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
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 transition-colors shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
    </Can>
  );
}