"use client";

import { useState, useEffect } from "react";
import { useFiscalYear } from "@/hooks/use-fiscal-year";
import { FiscalYearSelector } from "@/components/FiscalYearSelector";
import { useRouter } from "next/navigation";
import {
  Plus, Search, Calendar, MapPin, Clock,
  Loader2, ChevronRight, Trash2, Compass,
  Mountain, TreePine, X, Users, Globe,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary } from "@/lib/api/itineraryApi";

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, {
  label: string;
  dotClass: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
}> = {
  draft: {
    label: "Draft",
    dotClass: "bg-slate-400",
    textClass: "text-slate-600",
    bgClass: "bg-slate-100",
    borderClass: "border-slate-200",
  },
  confirmed: {
    label: "Confirmed",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-700",
    bgClass: "bg-emerald-50",
    borderClass: "border-emerald-200",
  },
  cancelled: {
    label: "Cancelled",
    dotClass: "bg-red-400",
    textClass: "text-red-600",
    bgClass: "bg-red-50",
    borderClass: "border-red-200",
  },
};

// ─── Gradient palettes per trip (deterministic by title hash) ─────────────────

const CARD_PALETTES = [
  { from: "#0f4c81", to: "#1e88e5", accent: "#64b5f6" },
  { from: "#1b5e20", to: "#43a047", accent: "#a5d6a7" },
  { from: "#4a148c", to: "#8e24aa", accent: "#ce93d8" },
  { from: "#bf360c", to: "#f4511e", accent: "#ffab91" },
  { from: "#006064", to: "#00acc1", accent: "#80deea" },
  { from: "#37474f", to: "#607d8b", accent: "#b0bec5" },
];

function getPalette(title: string) {
  const idx = title.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % CARD_PALETTES.length;
  return CARD_PALETTES[idx];
}

function getDestinationIcon(destination: string) {
  const key = (destination ?? "").toLowerCase();
  if (key.includes("everest") || key.includes("annapurna") || key.includes("mustang")) return Mountain;
  if (key.includes("chitwan") || key.includes("langtang")) return TreePine;
  return Globe;
}

// ─── Skeleton card ────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-white border border-slate-100 overflow-hidden animate-pulse">
      <div className="h-36 bg-slate-200" />
      <div className="p-4 space-y-3">
        <div className="h-4 bg-slate-200 rounded-full w-3/4" />
        <div className="h-3 bg-slate-100 rounded-full w-1/2" />
        <div className="h-3 bg-slate-100 rounded-full w-2/3" />
      </div>
    </div>
  );
}

// ─── Trip card ────────────────────────────────────────────────────────────────

function TripCard({
  it,
  onOpen,
  onDelete,
  deleting,
}: {
  it: Itinerary;
  onOpen: () => void;
  onDelete: (e: React.MouseEvent) => void;
  deleting: boolean;
}) {
  const palette = getPalette(it.title);
  const DestIcon = getDestinationIcon(it.destination ?? it.title);
  const statusCfg = STATUS_CONFIG[it.status] ?? STATUS_CONFIG.draft;
  const days = it.totalDays ?? 0;
  const nights = it.totalNights ?? 0;

  return (
    <div
      onClick={onOpen}
      className="group relative rounded-2xl bg-white border border-slate-100 hover:border-slate-200 hover:shadow-xl hover:shadow-slate-200/60 transition-all duration-300 overflow-hidden cursor-pointer flex flex-col"
      style={{ minHeight: 260 }}
    >
      {/* Hero gradient banner */}
      <div
        className="relative h-36 flex-shrink-0 flex items-end p-4"
        style={{ background: `linear-gradient(135deg, ${palette.from} 0%, ${palette.to} 100%)` }}
      >
        {/* Decorative circles */}
        <div
          className="absolute top-4 right-4 w-20 h-20 rounded-full opacity-20"
          style={{ background: palette.accent }}
        />
        <div
          className="absolute -bottom-6 -right-4 w-28 h-28 rounded-full opacity-10"
          style={{ background: palette.accent }}
        />

        {/* Icon */}
        <div className="relative z-10 w-10 h-10 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center border border-white/20">
          <DestIcon className="h-5 w-5 text-white" />
        </div>

        {/* Status badge */}
        <div className="absolute top-3 right-3 z-10">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg border",
              statusCfg.textClass,
              statusCfg.bgClass,
              statusCfg.borderClass,
              "bg-white/90 backdrop-blur-sm"
            )}
          >
            <span className={cn("w-1.5 h-1.5 rounded-full", statusCfg.dotClass)} />
            {statusCfg.label}
          </span>
        </div>

        {/* Delete button */}
        <button
          onClick={onDelete}
          disabled={deleting}
          className="absolute top-3 left-3 z-10 w-7 h-7 rounded-lg bg-black/20 hover:bg-red-500 text-white/60 hover:text-white opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center"
          title="Delete trip"
        >
          {deleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 p-4 flex flex-col">
        <h3 className="text-[14px] font-bold text-slate-900 group-hover:text-blue-700 transition-colors leading-snug mb-1 line-clamp-2">
          {it.title}
        </h3>

        {it.destination && (
          <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-3">
            <MapPin className="h-3 w-3 flex-shrink-0" />
            <span className="truncate">{it.destination}</span>
          </div>
        )}

        <div className="mt-auto space-y-1.5">
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <Calendar className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            <span>
              {it.startDate && it.endDate
                ? `${format(parseISO(it.startDate), "MMM d")} – ${format(parseISO(it.endDate), "MMM d, yyyy")}`
                : `${it.numberOfDays ?? it.totalDays ?? 0} day${(it.numberOfDays ?? it.totalDays ?? 0) !== 1 ? "s" : ""}`}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <Clock className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
            <span>
              {days} day{days !== 1 ? "s" : ""} · {nights} night{nights !== 1 ? "s" : ""}
            </span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50">
        <span className="text-[11px] text-slate-400">
          {it.reservations?.length ?? 0}{" "}
          reservation{(it.reservations?.length ?? 0) !== 1 ? "s" : ""}
        </span>
        <div className="flex items-center gap-1 text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="text-[11px] font-semibold">Open</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </div>
      </div>
    </div>
  );
}

// ─── New trip card ─────────────────────────────────────────────────────────────

function NewTripCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group rounded-2xl border-2 border-dashed border-slate-200 hover:border-blue-400 bg-white hover:bg-blue-50/40 transition-all duration-300 flex flex-col items-center justify-center gap-3 min-h-[260px]"
    >
      <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center transition-colors duration-300">
        <Plus className="h-6 w-6 text-slate-400 group-hover:text-blue-600 transition-colors duration-300" />
      </div>
      <div className="text-center">
        <p className="text-[13px] font-bold text-slate-500 group-hover:text-blue-700 transition-colors">
          New trip
        </p>
        <p className="text-[12px] text-slate-400 mt-0.5">Start planning</p>
      </div>
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function AllItinerariesPage() {
  const router = useRouter();
  const { years, selectedFyId, setSelectedFyId, loading: fyLoading } = useFiscalYear();
  const [items, setItems] = useState<Itinerary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = async (q = "", s = "", fyId?: string | null) => {
    setLoading(true);
    const data = await itineraryApi
      .list({ search: q || undefined, status: s || undefined, fiscalYearId: fyId || undefined })
      .catch(() => []);
    setItems(data);
    setLoading(false);
  };

  useEffect(() => { if (!fyLoading) load("", "", selectedFyId); }, [selectedFyId, fyLoading]);

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this itinerary?")) return;
    setDeleting(id);
    await itineraryApi.remove(id).catch(() => null);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setDeleting(null);
  };

  const filtered = items.filter((it) => {
    const matchQ =
      !search ||
      it.title.toLowerCase().includes(search.toLowerCase()) ||
      (it.destination ?? "").toLowerCase().includes(search.toLowerCase());
    const matchS = !status || it.status === status;
    return matchQ && matchS;
  });

  const STATUS_TABS = [
    { value: "", label: "All", count: items.length },
    { value: "draft", label: "Draft", count: items.filter((i) => i.status === "draft").length },
    { value: "confirmed", label: "Confirmed", count: items.filter((i) => i.status === "confirmed").length },
    { value: "cancelled", label: "Cancelled", count: items.filter((i) => i.status === "cancelled").length },
  ];

  return (
    <div className="min-h-screen bg-[#f7f8fc] font-sans">
      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            {/* Brand + title */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center flex-shrink-0">
                <Compass className="h-4 w-4 text-white" />
              </div>
              <div>
                <h1 className="text-[18px] font-bold text-slate-900 leading-tight tracking-tight">
                  My trips
                </h1>
                <p className="text-[11px] text-slate-400 leading-tight">
                  {loading
                    ? "Loading…"
                    : `${items.length} trip${items.length !== 1 ? "s" : ""} planned`}
                </p>
              </div>
            </div>

            {/* Fiscal Year + Search + new trip */}
            <div className="flex items-center gap-2">
              <FiscalYearSelector
                years={years}
                selectedFyId={selectedFyId}
                onChange={(id) => { setSelectedFyId(id); }}
                loading={fyLoading}
              />
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search trips…"
                  className="w-52 h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50 text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                onClick={() => router.push("/itinerary")}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold transition-colors"
              >
                <Plus className="h-4 w-4" />
                New trip
              </button>
            </div>
          </div>

          {/* Status tabs */}
          <div className="flex items-center gap-0.5 mt-4">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value || "all"}
                onClick={() => setStatus(tab.value)}
                className={cn(
                  "inline-flex items-center gap-2 h-8 px-3.5 rounded-lg text-[12px] font-semibold transition-all",
                  status === tab.value
                    ? "bg-slate-900 text-white"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "text-[10px] font-bold rounded-md px-1.5 py-0.5 min-w-[18px] text-center",
                    status === tab.value
                      ? "bg-white/20 text-white"
                      : "bg-slate-200 text-slate-500"
                  )}
                >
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : filtered.length === 0 && !search && !status ? (
          /* Empty state */
          <div className="flex flex-col items-center justify-center py-32 text-center">
            <div className="w-20 h-20 rounded-3xl bg-blue-50 border border-blue-100 flex items-center justify-center mb-6">
              <Globe className="h-10 w-10 text-blue-400" />
            </div>
            <h3 className="text-[18px] font-bold text-slate-800 mb-2">No trips yet</h3>
            <p className="text-[13px] text-slate-400 max-w-xs mb-6 leading-relaxed">
              Create your first trip and start planning your next adventure.
            </p>
            <button
              onClick={() => router.push("/itinerary")}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold transition-colors"
            >
              <Plus className="h-4 w-4" />
              Plan your first trip
            </button>
          </div>
        ) : filtered.length === 0 ? (
          /* No results */
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Search className="h-10 w-10 text-slate-300 mb-4" />
            <h3 className="text-[16px] font-bold text-slate-700 mb-1">No trips match</h3>
            <p className="text-[13px] text-slate-400">Try a different search or filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {/* New trip card */}
            <NewTripCard onClick={() => router.push("/itinerary")} />

            {filtered.map((it) => (
              <TripCard
                key={it.id}
                it={it}
                onOpen={() => router.push(`/itinerary/plan/${it.id}`)}
                onDelete={(e) => { e.stopPropagation(); handleDelete(it.id); }}
                deleting={deleting === it.id}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}