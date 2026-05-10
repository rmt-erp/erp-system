"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Search, Calendar, MapPin, Clock,
  Loader2, ChevronRight, Trash2, Compass,
  Mountain, TreePine, X, CheckCircle2, FileEdit, Ban,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary } from "@/lib/api/itineraryApi";

const STATUS_CONFIG: Record<string, { label: string; dot: string; text: string; bg: string; border: string }> = {
  draft:     { label: "Draft",     dot: "bg-stone-400",    text: "text-stone-600",    bg: "bg-stone-100",    border: "border-stone-200"    },
  confirmed: { label: "Confirmed", dot: "bg-emerald-500",  text: "text-emerald-700",  bg: "bg-emerald-50",   border: "border-emerald-200"  },
  cancelled: { label: "Cancelled", dot: "bg-red-400",      text: "text-red-600",      bg: "bg-red-50",       border: "border-red-200"      },
};

function getDestinationIcon(destination: string) {
  const key = destination?.toLowerCase() ?? "";
  if (key.includes("everest") || key.includes("annapurna") || key.includes("mustang")) return Mountain;
  if (key.includes("chitwan") || key.includes("langtang")) return TreePine;
  return Compass;
}

const ACCENT_COLORS = [
  { bg: "bg-amber-600",   light: "bg-amber-50",   text: "text-amber-600"   },
  { bg: "bg-teal-600",    light: "bg-teal-50",     text: "text-teal-600"    },
  { bg: "bg-violet-600",  light: "bg-violet-50",   text: "text-violet-600"  },
  { bg: "bg-rose-600",    light: "bg-rose-50",     text: "text-rose-600"    },
  { bg: "bg-sky-600",     light: "bg-sky-50",      text: "text-sky-600"     },
  { bg: "bg-emerald-600", light: "bg-emerald-50",  text: "text-emerald-600" },
];

function getAccent(title: string) {
  const idx = title.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % ACCENT_COLORS.length;
  return ACCENT_COLORS[idx];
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

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this itinerary?")) return;
    setDeleting(id);
    await itineraryApi.remove(id).catch(() => null);
    setItems(prev => prev.filter(i => i.id !== id));
    setDeleting(null);
  };

  const filtered = items.filter(it => {
    const matchQ = !search || it.title.toLowerCase().includes(search.toLowerCase()) || (it.destination ?? "").toLowerCase().includes(search.toLowerCase());
    const matchS = !status || it.status === status;
    return matchQ && matchS;
  });

  const STATUS_TABS = [
    { value: "",          label: "All",       count: items.length },
    { value: "draft",     label: "Draft",     count: items.filter(i => i.status === "draft").length },
    { value: "confirmed", label: "Confirmed", count: items.filter(i => i.status === "confirmed").length },
    { value: "cancelled", label: "Cancelled", count: items.filter(i => i.status === "cancelled").length },
  ];

  return (
    <div className="min-h-screen bg-stone-50 font-sans">
      {/* ── Page title row ── */}
      <div className="bg-white border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-6 py-8">
          <div className="flex items-end justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-stone-900 tracking-tight">My trips</h1>
              <p className="text-[13px] text-stone-400 mt-1">
                {loading ? "Loading…" : `${items.length} trip${items.length !== 1 ? "s" : ""} planned`}
              </p>
            </div>

            {/* Search */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search trips…"
                  className="w-56 h-9 pl-10 pr-4 rounded-xl border border-stone-200 bg-stone-50 text-[13px] text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-amber-400 focus:bg-white transition-colors"
                />
                {search && (
                  <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Status tabs */}
          <div className="flex items-center gap-1">
            {STATUS_TABS.map(tab => (
              <button
                key={tab.value || "all"}
                onClick={() => setStatus(tab.value)}
                className={cn(
                  "inline-flex items-center gap-2 h-8 px-3.5 rounded-lg text-[12px] font-semibold transition-all",
                  status === tab.value
                    ? "bg-stone-900 text-white"
                    : "text-stone-500 hover:bg-stone-100 hover:text-stone-700"
                )}
              >
                {tab.label}
                <span className={cn(
                  "text-[10px] font-bold rounded-md px-1.5 py-0.5 min-w-[18px] text-center",
                  status === tab.value ? "bg-white/20 text-white" : "bg-stone-200 text-stone-500"
                )}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="max-w-6xl mx-auto px-6 py-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-32 gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-amber-600" />
            <p className="text-[13px] text-stone-400">Loading your trips…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-32 text-center">
            <div className="w-16 h-16 rounded-2xl bg-stone-100 flex items-center justify-center mb-5">
              <Compass className="h-8 w-8 text-stone-400" />
            </div>
            <h3 className="text-[17px] font-bold text-stone-800 mb-2">
              {search || status ? "No trips match" : "No trips yet"}
            </h3>
            <p className="text-[13px] text-stone-400 max-w-xs mb-6 leading-relaxed">
              {search || status
                ? "Try a different search or filter."
                : "Create your first trip and start planning your adventure."}
            </p>
            <button
              onClick={() => router.push("/itinerary")}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-semibold transition-colors"
            >
              <Plus className="h-4 w-4" />Plan your first trip
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">

            {/* New trip card */}
            <button
              onClick={() => router.push("/itinerary")}
              className="group rounded-2xl border-2 border-dashed border-stone-200 hover:border-amber-400 bg-white hover:bg-amber-50/50 transition-all flex flex-col items-center justify-center py-10 gap-3 min-h-[220px]"
            >
              <div className="w-10 h-10 rounded-xl bg-stone-100 group-hover:bg-amber-100 flex items-center justify-center transition-colors">
                <Plus className="h-5 w-5 text-stone-400 group-hover:text-amber-600 transition-colors" />
              </div>
              <div>
                <p className="text-[13px] font-semibold text-stone-500 group-hover:text-amber-700 transition-colors text-center">New trip</p>
                <p className="text-[12px] text-stone-400 text-center mt-0.5">Start planning</p>
              </div>
            </button>

            {filtered.map(it => {
              const accent    = getAccent(it.title);
              const DestIcon  = getDestinationIcon(it.destination ?? it.title);
              const statusCfg = STATUS_CONFIG[it.status] ?? STATUS_CONFIG.draft;

              return (
                <div
                  key={it.id}
                  className="group relative rounded-2xl bg-white border border-stone-200 hover:border-stone-300 hover:shadow-lg hover:shadow-stone-100 transition-all overflow-hidden cursor-pointer flex flex-col"
                  onClick={() => router.push(`/itinerary/plan/${it.id}`)}
                >
                  {/* Color band */}
                  <div className={cn("h-1.5 w-full", accent.bg)} />

                  <div className="p-5 flex-1">
                    {/* Row: icon + status + delete */}
                    <div className="flex items-start justify-between mb-4">
                      <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", accent.light)}>
                        <DestIcon className={cn("h-5 w-5", accent.text)} />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-lg border", statusCfg.text, statusCfg.bg, statusCfg.border)}>
                          <div className={cn("w-1.5 h-1.5 rounded-full", statusCfg.dot)} />
                          {statusCfg.label}
                        </span>
                        <button
                          onClick={e => { e.stopPropagation(); handleDelete(it.id); }}
                          disabled={deleting === it.id}
                          className="p-1.5 rounded-lg text-stone-300 hover:text-red-400 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          {deleting === it.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>

                    <h3 className="text-[15px] font-bold text-stone-900 group-hover:text-amber-700 transition-colors leading-tight mb-1">
                      {it.title}
                    </h3>
                    {it.destination && (
                      <div className="flex items-center gap-1 text-[12px] text-stone-400 mb-4">
                        <MapPin className="h-3 w-3" />
                        {it.destination}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[12px] text-stone-500">
                        <Calendar className="h-3.5 w-3.5 text-stone-400" />
                        {format(parseISO(it.startDate), "MMM d")} – {format(parseISO(it.endDate), "MMM d, yyyy")}
                      </div>
                      <div className="flex items-center gap-2 text-[12px] text-stone-500">
                        <Clock className="h-3.5 w-3.5 text-stone-400" />
                        {it.totalDays} days · {it.totalNights} nights
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="flex items-center justify-between px-5 py-3 border-t border-stone-100 bg-stone-50">
                    <span className="text-[11px] text-stone-400">
                      {it.reservations?.length ?? 0} reservation{(it.reservations?.length ?? 0) !== 1 ? "s" : ""}
                    </span>
                    <div className="flex items-center gap-1 text-amber-600 opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="text-[11px] font-semibold">Open</span>
                      <ChevronRight className="h-3.5 w-3.5" />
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