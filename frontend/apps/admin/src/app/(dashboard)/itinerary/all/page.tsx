"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Search, Calendar, MapPin, Clock,
  Loader2, ChevronRight, Trash2, Navigation,
  Mountain, TreePine, Compass, X, LayoutGrid,
  CheckCircle2, FileEdit, Ban,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary } from "@/lib/api/itineraryApi";

const STATUS_CONFIG: Record<string, { label: string; style: string; dot: string }> = {
  draft:     { label: "Draft",     style: "bg-slate-100 text-slate-600",         dot: "bg-slate-400"   },
  confirmed: { label: "Confirmed", style: "bg-emerald-100 text-emerald-700",     dot: "bg-emerald-500" },
  cancelled: { label: "Cancelled", style: "bg-red-100 text-red-600",             dot: "bg-red-500"     },
};

const STATUS_ICONS: Record<string, any> = {
  draft:     FileEdit,
  confirmed: CheckCircle2,
  cancelled: Ban,
};

function getDestinationIcon(destination: string) {
  const key = destination?.toLowerCase() ?? "";
  if (key.includes("everest") || key.includes("annapurna") || key.includes("mustang")) return Mountain;
  if (key.includes("chitwan") || key.includes("langtang")) return TreePine;
  return Compass;
}

function getCardAccent(title: string) {
  const accents = [
    { border: "border-l-blue-500",   icon: "bg-blue-50 text-blue-600"   },
    { border: "border-l-violet-500", icon: "bg-violet-50 text-violet-600"},
    { border: "border-l-emerald-500",icon: "bg-emerald-50 text-emerald-600"},
    { border: "border-l-amber-500",  icon: "bg-amber-50 text-amber-600"  },
    { border: "border-l-sky-500",    icon: "bg-sky-50 text-sky-600"      },
    { border: "border-l-rose-500",   icon: "bg-rose-50 text-rose-600"    },
  ];
  const idx = title.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) % accents.length;
  return accents[idx];
}

export default function AllItinerariesPage() {
  const router = useRouter();
  const [items,    setItems]    = useState<Itinerary[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState("");
  const [status,   setStatus]   = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = async (q = "", s = "") => {
    setLoading(true);
    const data = await itineraryApi.list({ search: q || undefined, status: s || undefined }).catch(() => []);
    setItems(data);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleSearch = (v: string) => { setSearch(v); load(v, status); };
  const handleStatus = (v: string) => { setStatus(v); load(search, v); };
  const handleDelete = async (id: string) => {
    if (!confirm("Delete this itinerary?")) return;
    setDeleting(id);
    await itineraryApi.remove(id).catch(() => null);
    setItems(prev => prev.filter(i => i.id !== id));
    setDeleting(null);
  };

  const hasActiveFilters = search || status;

  const STATUS_TABS = [
    { value: "",          label: "All",       count: items.length },
    { value: "draft",     label: "Draft",     count: items.filter(i => i.status === "draft").length },
    { value: "confirmed", label: "Confirmed", count: items.filter(i => i.status === "confirmed").length },
    { value: "cancelled", label: "Cancelled", count: items.filter(i => i.status === "cancelled").length },
  ];

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      {/* ── Navbar ── */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between" style={{ height: "52px" }}>
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-blue-700 flex items-center justify-center">
              <Navigation className="h-3.5 w-3.5 text-white" />
            </div>
            <span className="text-sm font-semibold text-slate-900 tracking-tight">TripPlanner</span>
          </div>
          <button
            onClick={() => router.push("/itinerary")}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            New trip
          </button>
        </div>
      </header>

      {/* ── Page header ── */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-7">
          <div className="flex items-start justify-between mb-5">
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">My trips</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {loading ? "Loading…" : `${items.length} trip${items.length !== 1 ? "s" : ""} planned`}
              </p>
            </div>

            {/* Search + filter */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => handleSearch(e.target.value)}
                  placeholder="Search trips…"
                  className="w-52 h-9 pl-9 pr-4 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
                />
                {search && (
                  <button onClick={() => handleSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              {hasActiveFilters && (
                <button
                  onClick={() => { setSearch(""); setStatus(""); load("", ""); }}
                  className="h-9 px-3 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-500 hover:border-red-300 hover:text-red-500 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Status tabs */}
          <div className="flex items-center gap-1">
            {STATUS_TABS.map(tab => (
              <button
                key={tab.value || "all"}
                onClick={() => handleStatus(tab.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold transition-all",
                  status === tab.value
                    ? "bg-blue-700 text-white"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                )}
              >
                {tab.label}
                <span className={cn(
                  "text-[9px] font-bold rounded px-1 py-px",
                  status === tab.value ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"
                )}>{tab.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="max-w-6xl mx-auto px-6 py-7">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            <p className="text-xs text-slate-400">Loading trips…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 text-center">
            <div className="w-14 h-14 rounded-xl bg-slate-100 flex items-center justify-center mb-4">
              <Navigation className="h-7 w-7 text-slate-400" />
            </div>
            <h3 className="text-base font-bold text-slate-800 mb-1">
              {hasActiveFilters ? "No trips match" : "No trips yet"}
            </h3>
            <p className="text-xs text-slate-400 max-w-xs mb-5">
              {hasActiveFilters
                ? "Try adjusting your search or filters."
                : "Plan your first adventure and it will appear here."}
            </p>
            <button
              onClick={() => router.push("/itinerary")}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />Plan your first trip
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {/* New trip card */}
            <button
              onClick={() => router.push("/itinerary")}
              className="group rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-400 bg-white hover:bg-blue-50 transition-all flex flex-col items-center justify-center py-9 gap-2 min-h-[200px]"
            >
              <div className="w-9 h-9 rounded-lg bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center transition-colors">
                <Plus className="h-4 w-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 group-hover:text-blue-700 transition-colors text-center">New trip</p>
                <p className="text-[10px] text-slate-400 text-center mt-0.5">Start planning</p>
              </div>
            </button>

            {items.map(it => {
              const accent = getCardAccent(it.title);
              const DestIcon = getDestinationIcon(it.destination ?? it.title);
              const statusCfg = STATUS_CONFIG[it.status] ?? STATUS_CONFIG.draft;
              const StatusIcon = STATUS_ICONS[it.status] ?? FileEdit;

              return (
                <div
                  key={it.id}
                  className={cn(
                    "group relative rounded-xl bg-white border border-slate-200 border-l-4 hover:border-slate-300 hover:shadow-md transition-all overflow-hidden cursor-pointer flex flex-col",
                    accent.border
                  )}
                  onClick={() => router.push(`/itinerary/plan/${it.id}`)}
                >
                  {/* Top area */}
                  <div className="p-4 flex-1">
                    {/* Header row */}
                    <div className="flex items-start justify-between mb-3">
                      <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center", accent.icon)}>
                        <DestIcon className="h-4 w-4" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded", statusCfg.style)}>
                          <div className={cn("w-1 h-1 rounded-full", statusCfg.dot)} />
                          {statusCfg.label}
                        </span>
                        <button
                          onClick={e => { e.stopPropagation(); handleDelete(it.id); }}
                          disabled={deleting === it.id}
                          className="p-1 rounded text-slate-300 hover:text-red-400 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          {deleting === it.id
                            ? <Loader2 className="h-3 w-3 animate-spin" />
                            : <Trash2 className="h-3 w-3" />
                          }
                        </button>
                      </div>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-700 transition-colors leading-tight mb-0.5">
                      {it.title}
                    </h3>
                    {it.destination && (
                      <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-3">
                        <MapPin className="h-2.5 w-2.5" />
                        {it.destination}
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Calendar className="h-3 w-3 text-slate-400" />
                        {format(parseISO(it.startDate), "MMM d")} – {format(parseISO(it.endDate), "MMM d, yyyy")}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3 text-slate-400" />
                        {it.totalDays}d / {it.totalNights}n
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-100 bg-slate-50">
                    <span className="text-[10px] text-slate-400">
                      {it.reservations?.length ?? 0} reservation{(it.reservations?.length ?? 0) !== 1 ? "s" : ""}
                    </span>
                    <div className="flex items-center gap-1 text-blue-700 opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="text-[10px] font-semibold">Open</span>
                      <ChevronRight className="h-3 w-3" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}