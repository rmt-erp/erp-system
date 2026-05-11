"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  MapPin, FileText, Plus, X, Hotel, Bus, Plane, UserCheck, Compass,
  FileKey, Clock, Edit2, Loader2, ArrowLeft,
  ChevronLeft, ChevronRight as ChevronRightIcon, Search,
  Bookmark, Banknote, Calendar, TrendingUp,
  LayoutList, Navigation, Receipt, Globe, CheckCircle, StickyNote,
  AlignLeft,
} from "lucide-react";
import { format, parseISO, eachDayOfInterval } from "date-fns";
import { cn } from "@/lib/utils";
import {
  itineraryApi,
  Itinerary,
  ItineraryReservation,
  ItineraryDayActivity,
  ItineraryDay,
} from "@/lib/api/itineraryApi";
import { vendorApi } from "@/lib/api/vendorApi";
import { serviceApi } from "@/lib/api/serviceApi";
import { apiClient } from "@/lib/api/client";

// ─── Types ────────────────────────────────────────────────────────────────────

type SidebarSection = "overview" | "itinerary" | "pricing";

// ─── Constants ───────────────────────────────────────────────────────────────

const RESERVATION_TYPES = [
  { type: "hotel"    as const, label: "Hotel",     Icon: Hotel,     color: "text-amber-700",   bg: "bg-amber-50",   border: "border-amber-200",  pill: "bg-amber-100 text-amber-800"    },
  { type: "transport"as const, label: "Transport", Icon: Bus,       color: "text-sky-700",     bg: "bg-sky-50",     border: "border-sky-200",    pill: "bg-sky-100 text-sky-800"        },
  { type: "airline"  as const, label: "Airline",   Icon: Plane,     color: "text-violet-700",  bg: "bg-violet-50",  border: "border-violet-200", pill: "bg-violet-100 text-violet-800"  },
  { type: "guide"    as const, label: "Guide",     Icon: UserCheck, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200",pill: "bg-emerald-100 text-emerald-800"},
  { type: "activity" as const, label: "Activity",  Icon: Compass,   color: "text-blue-700",    bg: "bg-blue-50",    border: "border-blue-200",   pill: "bg-blue-100 text-blue-800"      },
  { type: "permit"   as const, label: "Permit",    Icon: FileKey,   color: "text-rose-700",    bg: "bg-rose-50",    border: "border-rose-200",   pill: "bg-rose-100 text-rose-800"      },
] as const;

const ACTIVITY_TYPE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  hotel: Hotel, transport: Bus, airline: Plane,
  guide: UserCheck, activity: Compass, permit: FileKey, custom: StickyNote,
};

const ACTIVITY_TYPE_META: Record<string, { color: string; bg: string; border: string }> = {
  hotel:     { color: "text-amber-700",   bg: "bg-amber-50",   border: "border-amber-200"   },
  transport: { color: "text-sky-700",     bg: "bg-sky-50",     border: "border-sky-200"     },
  airline:   { color: "text-violet-700",  bg: "bg-violet-50",  border: "border-violet-200"  },
  guide:     { color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
  activity:  { color: "text-blue-700",    bg: "bg-blue-50",    border: "border-blue-200"    },
  permit:    { color: "text-rose-700",    bg: "bg-rose-50",    border: "border-rose-200"    },
  custom:    { color: "text-slate-500",   bg: "bg-slate-100",  border: "border-slate-200"   },
};

function uuid() { return crypto.randomUUID(); }

// ─── Data fetchers ────────────────────────────────────────────────────────────

async function fetchHotels(page = 1, search = "") {
  const all = await vendorApi.list({ search });
  const hotels = all.filter((v: any) =>
    v.category?.name?.toLowerCase().includes("hotel") ||
    v.category?.name?.toLowerCase().includes("lodge") ||
    v.category?.name?.toLowerCase().includes("resort")
  );
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: hotels.slice(start, start + perPage), total: hotels.length };
}

async function fetchVendorsByType(type: string, page = 1, search = "") {
  const all = await vendorApi.list({ search });
  const filtered = all.filter((v: any) =>
    v.category?.name?.toLowerCase().includes(type.toLowerCase())
  );
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}

async function fetchServices(categoryKeyword: string, page = 1, search = "") {
  const all = await serviceApi.list({ search });
  const filtered = all.filter((s: any) =>
    s.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase())
  );
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}

async function fetchActivities(page = 1, search = "") {
  const res = await apiClient.get("/inventory/activities").then((r: any) => r.data).catch(() => []);
  const items: any[] = Array.isArray(res) ? res : [];
  const filtered = search ? items.filter(a => a.productName?.toLowerCase().includes(search.toLowerCase())) : items;
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}

// ─── Reservation Modal ────────────────────────────────────────────────────────

function ReservationModal({
  type,
  onClose,
  onSelect,
}: {
  type: ItineraryReservation["type"];
  onClose: () => void;
  onSelect: (item: any) => void;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const def = RESERVATION_TYPES.find((r) => r.type === type) ?? RESERVATION_TYPES[0];

  const load = useCallback(
    async (p: number, q: string) => {
      setLoading(true);
      try {
        let res: { items: any[]; total: number };
        if      (type === "hotel")     res = await fetchHotels(p, q);
        else if (type === "transport") res = await fetchVendorsByType("transport", p, q);
        else if (type === "airline")   res = await fetchServices("airline", p, q);
        else if (type === "guide")     res = await fetchServices("guide", p, q);
        else if (type === "permit")    res = await fetchServices("permit", p, q);
        else if (type === "activity")  res = await fetchActivities(p, q);
        else                           res = { items: [], total: 0 };
        setItems(res.items);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    },
    [type]
  );

  useEffect(() => { load(1, ""); }, [load]);

  const totalPages = Math.ceil(total / 10);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/30 backdrop-blur-[2px]">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[78vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className={cn("h-9 w-9 rounded-xl flex items-center justify-center", def.bg)}>
              <def.Icon className={cn("h-4 w-4", def.color)} />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-slate-900">Select {def.label}</h2>
              {total > 0 && <p className="text-[11px] text-slate-400">{total} available</p>}
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-slate-100">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); load(1, e.target.value); }}
              placeholder={`Search ${def.label.toLowerCase()}…`}
              className="w-full h-9 pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-[13px] placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
            />
          </div>
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5">
          {loading ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-14">
              <def.Icon className={cn("h-10 w-10 mx-auto mb-3 opacity-20", def.color)} />
              <p className="text-[13px] text-slate-400">No {def.label.toLowerCase()} found</p>
            </div>
          ) : (
            items.map((item) => {
              const name = item.name ?? item.productName ?? item.guideName ?? "—";
              const sub  = item.category?.name ?? item.status ?? "";
              return (
                <button
                  key={item.id}
                  onClick={() => onSelect(item)}
                  className="w-full text-left px-4 py-3 rounded-xl border border-slate-100 hover:border-blue-200 hover:bg-blue-50 transition-all group flex items-center justify-between"
                >
                  <div>
                    <p className="text-[13px] font-semibold text-slate-800 group-hover:text-blue-800 transition-colors">{name}</p>
                    {sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}
                  </div>
                  <ChevronRightIcon className="h-4 w-4 text-slate-300 group-hover:text-blue-500 transition-colors flex-shrink-0" />
                </button>
              );
            })
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
            <span className="text-[11px] text-slate-400">{items.length} of {total}</span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => { const p = Math.max(1, page - 1); setPage(p); load(p, search); }}
                disabled={page === 1}
                className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 transition-colors flex items-center justify-center"
              >
                <ChevronLeft className="h-3.5 w-3.5 text-slate-600" />
              </button>
              <span className="text-[11px] font-semibold text-slate-600 px-1">{page}/{totalPages}</span>
              <button
                onClick={() => { const p = Math.min(totalPages, page + 1); setPage(p); load(p, search); }}
                disabled={page === totalPages}
                className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 transition-colors flex items-center justify-center"
              >
                <ChevronRightIcon className="h-3.5 w-3.5 text-slate-600" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Activity Item ────────────────────────────────────────────────────────────

function ActivityItem({
  activity,
  onChange,
  onRemove,
  onPickVendor,
}: {
  activity: ItineraryDayActivity;
  onChange: (a: ItineraryDayActivity) => void;
  onRemove: () => void;
  onPickVendor: () => void;
}) {
  const [editing, setEditing] = useState(!activity.title || activity.title.startsWith("New "));
  const Icon = ACTIVITY_TYPE_ICONS[activity.type] ?? FileText;
  const meta = ACTIVITY_TYPE_META[activity.type] ?? ACTIVITY_TYPE_META.custom;

  return (
    <div className="group relative flex gap-3.5 p-4 rounded-2xl border border-slate-200 hover:border-slate-300 bg-white hover:shadow-md hover:shadow-slate-100 transition-all">
      {/* Type icon */}
      <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5", meta.bg)}>
        <Icon className={cn("h-4 w-4", meta.color)} />
      </div>

      <div className="flex-1 min-w-0 space-y-2">
        {/* Title */}
        {editing ? (
          <input
            autoFocus
            value={activity.title}
            onChange={(e) => onChange({ ...activity, title: e.target.value })}
            onBlur={() => setEditing(false)}
            placeholder="Activity title…"
            className="w-full text-[14px] font-bold bg-transparent border-b-2 border-blue-400 focus:outline-none text-slate-900 placeholder:text-slate-400 pb-0.5"
          />
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="flex items-center gap-2 text-[14px] font-bold text-slate-900 hover:text-blue-700 transition-colors text-left"
          >
            {activity.title || "Untitled"}
            <Edit2 className="h-3 w-3 opacity-0 group-hover:opacity-30 transition-opacity" />
          </button>
        )}

        {/* Ref badge */}
        {activity.refName && (
          <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-semibold rounded-lg px-2.5 py-1 border", meta.bg, meta.border, meta.color)}>
            <Icon className="h-3 w-3" />
            {activity.refName}
          </span>
        )}

        {/* Time + price row */}
        <div className="flex items-center gap-5 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="time"
              value={activity.time ?? ""}
              onChange={(e) => onChange({ ...activity, time: e.target.value || null })}
              className="text-[12px] text-slate-500 bg-transparent border-none focus:outline-none w-24"
            />
          </div>

          {activity.type === "activity" && (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Sell</span>
                <input
                  type="number"
                  value={activity.sellingPrice ?? ""}
                  onChange={(e) => onChange({ ...activity, sellingPrice: e.target.value ? Number(e.target.value) : null })}
                  placeholder="0"
                  className="w-20 text-[12px] text-slate-700 bg-transparent border-b border-slate-200 focus:outline-none focus:border-blue-400 transition-colors pb-0.5"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Agent</span>
                <input
                  type="number"
                  value={activity.agentPrice ?? ""}
                  onChange={(e) => onChange({ ...activity, agentPrice: e.target.value ? Number(e.target.value) : null })}
                  placeholder="0"
                  className="w-20 text-[12px] text-slate-700 bg-transparent border-b border-slate-200 focus:outline-none focus:border-blue-400 transition-colors pb-0.5"
                />
              </div>
            </div>
          )}
        </div>

        {/* Notes */}
        <textarea
          value={activity.notes ?? ""}
          onChange={(e) => onChange({ ...activity, notes: e.target.value || null })}
          placeholder="Add notes…"
          rows={1}
          className="w-full text-[12px] text-slate-500 bg-transparent resize-none focus:outline-none placeholder:text-slate-300 leading-relaxed"
        />
      </div>

      {/* Action buttons */}
      <div className="flex flex-col items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 pt-0.5">
        <button
          onClick={onRemove}
          className="w-7 h-7 rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-400 transition-colors flex items-center justify-center"
          title="Remove"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={onPickVendor}
          className="w-7 h-7 rounded-lg hover:bg-blue-50 text-slate-300 hover:text-blue-500 transition-colors flex items-center justify-center"
          title="Link vendor"
        >
          <Bookmark className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

// ─── Notes Section ────────────────────────────────────────────────────────────

type NoteList = { id: string; title: string; items: { id: string; content: string }[] };

function NotesSection({
  lists: rawLists,
  onChange,
}: {
  lists: NoteList[] | undefined | null;
  onChange: (lists: NoteList[]) => void;
}) {
  const lists: NoteList[] = rawLists ?? [];

  return (
    <div className="space-y-3">
      {lists.map((list, li) => (
        <div key={list.id} className="rounded-xl border border-slate-200 bg-white p-4">
          <input
            value={list.title}
            onChange={(e) =>
              onChange(lists.map((l, i) => (i === li ? { ...l, title: e.target.value } : l)))
            }
            className="w-full text-[13px] font-bold text-slate-800 bg-transparent border-none focus:outline-none mb-3"
            placeholder="List title…"
          />
          <div className="space-y-2">
            {list.items.map((item, ii) => (
              <div key={item.id} className="flex items-center gap-2.5 group/item">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0" />
                <input
                  value={item.content}
                  onChange={(e) =>
                    onChange(
                      lists.map((l, li2) =>
                        li2 === li
                          ? {
                              ...l,
                              items: l.items.map((it, ii2) =>
                                ii2 === ii ? { ...it, content: e.target.value } : it
                              ),
                            }
                          : l
                      )
                    )
                  }
                  className="flex-1 text-[13px] text-slate-700 bg-transparent border-none focus:outline-none"
                  placeholder="List item…"
                />
                <button
                  onClick={() =>
                    onChange(
                      lists.map((l, li2) =>
                        li2 === li
                          ? { ...l, items: l.items.filter((_, ii2) => ii2 !== ii) }
                          : l
                      )
                    )
                  }
                  className="opacity-0 group-hover/item:opacity-100 text-slate-300 hover:text-red-400 transition-all"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              onClick={() =>
                onChange(
                  lists.map((l, li2) =>
                    li2 === li
                      ? { ...l, items: [...l.items, { id: uuid(), content: "" }] }
                      : l
                  )
                )
              }
              className="flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-blue-600 transition-colors mt-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Add item
            </button>
          </div>
        </div>
      ))}
      <button
        onClick={() => onChange([...lists, { id: uuid(), title: "New List", items: [] }])}
        className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-700 transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
        New list
      </button>
    </div>
  );
}

// ─── Pricing Panel ────────────────────────────────────────────────────────────

function PricingPanel({ itinerary }: { itinerary: Itinerary }) {
  const reservations = itinerary.reservations ?? [];
  const days = itinerary.days ?? [];

  const activityItems: { name: string; sellingPrice: number | null; agentPrice: number | null }[] = [];
  days.forEach((d) =>
    (d.activities ?? []).forEach((a) => {
      if (a.type === "activity" && (a.sellingPrice || a.agentPrice)) {
        activityItems.push({
          name: a.refName ?? a.title,
          sellingPrice: a.sellingPrice ?? null,
          agentPrice: a.agentPrice ?? null,
        });
      }
    })
  );

  const fmt = (n: number | null | undefined) => (n != null ? `NPR ${n.toLocaleString()}` : "—");
  const totalSelling =
    reservations.reduce((s, r) => s + (r.sellingPrice ?? 0), 0) +
    activityItems.reduce((s, a) => s + (a.sellingPrice ?? 0), 0);
  const totalAgent =
    reservations.reduce((s, r) => s + (r.agentPrice ?? 0), 0) +
    activityItems.reduce((s, a) => s + (a.agentPrice ?? 0), 0);
  const margin = totalSelling - totalAgent;
  const marginPct = totalSelling > 0 ? Math.round((margin / totalSelling) * 100) : 0;

  const sections = RESERVATION_TYPES.map((def) => ({
    ...def,
    items: reservations.filter((r) => r.type === def.type),
  }));

  if (reservations.length === 0 && activityItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-5">
          <Banknote className="h-8 w-8 text-slate-400" />
        </div>
        <h3 className="text-[16px] font-bold text-slate-800 mb-2">No pricing yet</h3>
        <p className="text-[13px] text-slate-400 max-w-xs leading-relaxed">
          Add reservations or priced activities from the Overview tab to see a full cost breakdown.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total selling", value: fmt(totalSelling), sub: "Client price",  bgCls: "bg-blue-50 border-blue-200",      valCls: "text-blue-800"     },
          { label: "Agent cost",    value: fmt(totalAgent),   sub: "Your cost",     bgCls: "bg-slate-50 border-slate-200",    valCls: "text-slate-800"    },
          { label: "Margin",        value: fmt(margin),       sub: `${marginPct}%`, bgCls: "bg-emerald-50 border-emerald-200",valCls: "text-emerald-800"  },
        ].map((c) => (
          <div key={c.label} className={cn("rounded-2xl border p-4", c.bgCls)}>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.12em] mb-2">{c.label}</p>
            <p className={cn("text-[16px] font-bold", c.valCls)}>{c.value}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Per-type tables */}
      {sections.map((sec) => {
        if (sec.items.length === 0) return null;
        return (
          <div key={sec.type}>
            <div className="flex items-center gap-2.5 mb-3">
              <div className={cn("h-7 w-7 rounded-lg flex items-center justify-center", sec.bg)}>
                <sec.Icon className={cn("h-3.5 w-3.5", sec.color)} />
              </div>
              <h3 className="text-[12px] font-bold text-slate-500 uppercase tracking-wider">{sec.label}</h3>
            </div>
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Item</th>
                    <th className="text-right px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Selling</th>
                    <th className="text-right px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Agent</th>
                  </tr>
                </thead>
                <tbody>
                  {sec.items.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors">
                      <td className="px-4 py-3 text-[13px] font-medium text-slate-900">
                        {r.refName}
                        {r.roomType && <span className="text-slate-400 font-normal"> · {r.roomType}</span>}
                        {r.sector   && <span className="text-slate-400 font-normal"> · {r.sector}</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-[13px] font-semibold text-slate-800">{fmt(r.sellingPrice)}</td>
                      <td className="px-4 py-3 text-right text-[13px] text-slate-500">{fmt(r.agentPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Plan Page ───────────────────────────────────────────────────────────

const STATUS_STYLE: Record<string, string> = {
  confirmed: "bg-emerald-100 text-emerald-800 border-emerald-200",
  cancelled: "bg-red-100 text-red-700 border-red-200",
  draft:     "bg-slate-100 text-slate-600 border-slate-200",
};

export default function PlanPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [section, setSection]     = useState<SidebarSection>("overview");
  const [activeDay, setActiveDay] = useState<number>(1);
  const [modalType, setModalType] = useState<ItineraryReservation["type"] | null>(null);
  const [modalCtx, setModalCtx]   = useState<{ dayIdx?: number; actIdx?: number } | null>(null);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const autosave = useCallback(
    (updated: Itinerary) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        setSaving(true);
        try {
          await itineraryApi.update(updated.id, {
            days: updated.days,
            reservations: updated.reservations,
            noteLists: updated.noteLists,
            untitledSections: updated.untitledSections,
          });
        } finally {
          setSaving(false);
        }
      }, 800);
    },
    []
  );

  const mutate = useCallback(
    (updater: (prev: Itinerary) => Itinerary) => {
      setItinerary((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        autosave(next);
        return next;
      });
    },
    [autosave]
  );

  useEffect(() => {
    itineraryApi
      .get(id as string)
      .then((it) => { setItinerary(it); setLoading(false); })
      .catch(() => setLoading(false));
  }, [id]);

  // ── Loading ──
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#f7f8fc]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center">
            <Compass className="h-5 w-5 text-white" />
          </div>
          <p className="text-[13px] text-slate-400">Loading trip…</p>
        </div>
      </div>
    );
  }

  // ── Not found ──
  if (!itinerary) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#f7f8fc]">
        <div className="text-center">
          <p className="text-slate-500 text-[13px] mb-3">Itinerary not found.</p>
          <button
            onClick={() => router.push("/itinerary")}
            className="text-blue-600 text-[13px] font-semibold hover:underline"
          >
            ← Back
          </button>
        </div>
      </div>
    );
  }

  // ── Computed data ──
  const allDates: Date[] =
    itinerary.startDate && itinerary.endDate
      ? eachDayOfInterval({
          start: parseISO(itinerary.startDate),
          end: parseISO(itinerary.endDate),
        })
      : [];

  const ensuredDays: ItineraryDay[] = allDates.map((date, i) => {
    const dayNum = i + 1;
    const found  = itinerary.days.find((d) => d.dayNumber === dayNum);
    return found
      ? { ...found, activities: found.activities ?? [] }
      : { dayNumber: dayNum, date: format(date, "yyyy-MM-dd"), activities: [] };
  });

  const currentDay = ensuredDays.find((d) => d.dayNumber === activeDay);

  // ── Mutators ──
  const addActivity = (type: ItineraryDayActivity["type"]) => {
    mutate((prev) => ({
      ...prev,
      days: ensuredDays.map((d) =>
        d.dayNumber === activeDay
          ? {
              ...d,
              activities: [
                ...d.activities,
                {
                  id: uuid(),
                  type,
                  title: type === "custom" ? "New note" : `New ${type}`,
                },
              ],
            }
          : d
      ),
    }));
  };

  const updateActivity = (dayNum: number, actId: string, updated: ItineraryDayActivity) => {
    mutate((prev) => ({
      ...prev,
      days: ensuredDays.map((d) =>
        d.dayNumber === dayNum
          ? { ...d, activities: d.activities.map((a) => (a.id === actId ? updated : a)) }
          : d
      ),
    }));
  };

  const removeActivity = (dayNum: number, actId: string) => {
    mutate((prev) => ({
      ...prev,
      days: ensuredDays.map((d) =>
        d.dayNumber === dayNum
          ? { ...d, activities: d.activities.filter((a) => a.id !== actId) }
          : d
      ),
    }));
  };

  const handleReservationSelect = (item: any) => {
    if (!modalType) return;
    const name = item.name ?? item.productName ?? item.guideName ?? "—";

    if (modalCtx?.dayIdx !== undefined && modalCtx?.actIdx !== undefined) {
      const day = ensuredDays[modalCtx.dayIdx];
      const act = day.activities[modalCtx.actIdx];
      updateActivity(day.dayNumber, act.id, {
        ...act,
        refId: item.id,
        refName: name,
        type: modalType,
      });
    } else {
      mutate((prev) => ({
        ...prev,
        reservations: [
          ...prev.reservations,
          {
            type: modalType,
            refId: item.id,
            refName: name,
            sellingPrice: item.sellingPrice ?? null,
            agentPrice: item.agentPrice ?? null,
          },
        ],
      }));
    }
    setModalType(null);
    setModalCtx(null);
  };

  const NAV_ITEMS: { id: SidebarSection; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "overview",  label: "Overview",  Icon: Navigation },
    { id: "itinerary", label: "Itinerary", Icon: LayoutList  },
    { id: "pricing",   label: "Pricing",   Icon: Receipt     },
  ];

  // ─── Sidebar ──────────────────────────────────────────────────────────────

  const sidebar = (
    <aside className="w-60 flex-shrink-0 border-r border-slate-200 bg-white flex flex-col h-full">
      {/* Brand header */}
      <div className="px-4 py-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5 mb-4">
          <button
            onClick={() => router.push("/itinerary/all")}
            className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors flex-shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0">
            <Compass className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-[13px] font-bold text-slate-900 tracking-tight truncate">Trip Planner</span>
        </div>

        {/* Trip summary */}
        <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
          <h2 className="text-[13px] font-bold text-slate-900 truncate leading-tight mb-1">
            {itinerary.title}
          </h2>
          <p className="text-[11px] text-slate-400">
            {format(parseISO(itinerary.startDate), "MMM d")} –{" "}
            {format(parseISO(itinerary.endDate), "MMM d, yyyy")}
          </p>
          <div className="mt-2">
            <span
              className={cn(
                "text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg border",
                STATUS_STYLE[itinerary.status] ?? STATUS_STYLE.draft
              )}
            >
              {itinerary.status}
            </span>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="p-3 space-y-0.5 border-b border-slate-100">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            onClick={() => setSection(item.id)}
            className={cn(
              "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all text-left",
              section === item.id
                ? "bg-slate-900 text-white"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            )}
          >
            <item.Icon className="h-4 w-4 flex-shrink-0" />
            {item.label}
          </button>
        ))}
      </nav>

      {/* Day list — only shown in itinerary section */}
      {section === "itinerary" && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 mb-2">
            Days
          </p>
          {ensuredDays.map((d) => {
            const isActive = activeDay === d.dayNumber;
            return (
              <button
                key={d.dayNumber}
                onClick={() => setActiveDay(d.dayNumber)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-all",
                  isActive
                    ? "bg-blue-50 border border-blue-200"
                    : "hover:bg-slate-50 border border-transparent"
                )}
              >
                <div
                  className={cn(
                    "w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold flex-shrink-0",
                    isActive ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500"
                  )}
                >
                  {d.dayNumber}
                </div>
                <div className="min-w-0">
                  <div
                    className={cn(
                      "text-[12px] font-semibold truncate",
                      isActive ? "text-blue-800" : "text-slate-700"
                    )}
                  >
                    {format(parseISO(d.date), "EEE, MMM d")}
                  </div>
                  {d.activities.length > 0 && (
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {d.activities.length} item{d.activities.length !== 1 ? "s" : ""}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Autosave indicator */}
      <div className="px-5 py-3 border-t border-slate-100 flex items-center gap-1.5 mt-auto">
        {saving ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin text-slate-400" />
            <span className="text-[11px] text-slate-400">Saving…</span>
          </>
        ) : (
          <>
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="text-[11px] text-slate-400">Saved</span>
          </>
        )}
      </div>
    </aside>
  );

  // ─── Overview section ──────────────────────────────────────────────────────

  const overviewContent = (
    <div className="space-y-6">
      {/* Trip hero card */}
      <div className="rounded-2xl overflow-hidden bg-gradient-to-br from-slate-800 to-slate-900 p-6 relative">
        <div className="absolute top-0 right-0 w-48 h-48 rounded-full bg-blue-500/10 -translate-y-1/4 translate-x-1/4 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 rounded-full bg-blue-500/5 translate-y-1/4 -translate-x-1/4 pointer-events-none" />
        <div className="relative">
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] mb-1.5">
                Trip overview
              </p>
              <h1 className="text-[22px] font-bold text-white leading-tight">
                {itinerary.title}
              </h1>
            </div>
            <span
              className={cn(
                "text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg border",
                STATUS_STYLE[itinerary.status] ?? STATUS_STYLE.draft
              )}
            >
              {itinerary.status}
            </span>
          </div>
          <div className="flex items-center gap-4 text-[12px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {format(parseISO(itinerary.startDate), "MMM d")} –{" "}
              {format(parseISO(itinerary.endDate), "MMM d, yyyy")}
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              {itinerary.totalDays}D / {itinerary.totalNights}N
            </div>
          </div>
        </div>
      </div>

      {/* Reservations */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-[14px] font-bold text-slate-900">Reservations</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Hotels, transport, guides and permits
          </p>
        </div>

        {/* Type buttons */}
        <div className="px-5 py-4 grid grid-cols-3 gap-2 border-b border-slate-100">
          {RESERVATION_TYPES.map((def) => (
            <button
              key={def.type}
              onClick={() => { setModalType(def.type); setModalCtx(null); }}
              className={cn(
                "flex items-center gap-2 p-3 rounded-xl border transition-all hover:shadow-sm group",
                def.bg,
                def.border
              )}
            >
              <def.Icon className={cn("h-4 w-4 flex-shrink-0", def.color)} />
              <span className="text-[12px] font-semibold text-slate-700">{def.label}</span>
              <Plus className="h-3 w-3 text-slate-400 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          ))}
        </div>

        {/* Reservation list */}
        {(itinerary.reservations ?? []).length > 0 ? (
          <div className="px-5 py-4 space-y-2">
            {(itinerary.reservations ?? []).map((r, i) => {
              const def = RESERVATION_TYPES.find((d) => d.type === r.type);
              if (!def) return null;
              return (
                <div
                  key={i}
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:border-slate-200 group transition-all"
                >
                  <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0", def.bg)}>
                    <def.Icon className={cn("h-4 w-4", def.color)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-slate-900 truncate">{r.refName}</p>
                    <p className="text-[11px] text-slate-400">{def.label}</p>
                  </div>
                  {r.sellingPrice != null && (
                    <span className="text-[13px] font-semibold text-slate-700 flex-shrink-0">
                      NPR {r.sellingPrice.toLocaleString()}
                    </span>
                  )}
                  <button
                    onClick={() =>
                      mutate((prev) => ({
                        ...prev,
                        reservations: prev.reservations.filter((_, ii) => ii !== i),
                      }))
                    }
                    className="w-7 h-7 rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-5 py-6 text-center">
            <p className="text-[12px] text-slate-400">
              No reservations added yet. Use the buttons above to add one.
            </p>
          </div>
        )}
      </div>

      {/* Notes */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 mb-4">
          <AlignLeft className="h-4 w-4 text-slate-400" />
          <h2 className="text-[14px] font-bold text-slate-900">Notes</h2>
        </div>
        <NotesSection
          lists={itinerary.noteLists ?? []}
          onChange={(lists) => mutate((prev) => ({ ...prev, noteLists: lists }))}
        />
      </div>

      {/* Custom sections */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[14px] font-bold text-slate-900">Custom sections</h2>
          <button
            onClick={() =>
              mutate((prev) => ({
                ...prev,
                untitledSections: [
                  ...(prev.untitledSections ?? []),
                  { id: uuid(), title: "e.g. Restaurants", lists: [] },
                ],
              }))
            }
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-700 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            New section
          </button>
        </div>

        {(itinerary.untitledSections ?? []).length === 0 && (
          <p className="text-[12px] text-slate-400 text-center py-4">
            Add custom sections like restaurants, packing lists, or contacts.
          </p>
        )}

        {(itinerary.untitledSections ?? []).map((sec, si) => (
          <div key={sec.id} className="mb-4 rounded-xl border border-slate-200 p-4">
            <input
              value={sec.title}
              onChange={(e) =>
                mutate((prev) => ({
                  ...prev,
                  untitledSections: (prev.untitledSections ?? []).map((s, i) =>
                    i === si ? { ...s, title: e.target.value } : s
                  ),
                }))
              }
              className="w-full text-[13px] font-bold text-slate-800 bg-transparent border-none focus:outline-none mb-3"
              placeholder="Section title…"
            />
            <NotesSection
              lists={sec.lists}
              onChange={(lists) =>
                mutate((prev) => ({
                  ...prev,
                  untitledSections: (prev.untitledSections ?? []).map((s, i) =>
                    i === si ? { ...s, lists } : s
                  ),
                }))
              }
            />
          </div>
        ))}
      </div>
    </div>
  );

  // ─── Itinerary day view ────────────────────────────────────────────────────

  const itineraryContent = currentDay ? (
    <div>
      {/* Day header */}
      <div className="flex items-center gap-4 mb-6 pb-5 border-b border-slate-200">
        <div className="w-12 h-12 rounded-2xl bg-blue-600 flex items-center justify-center flex-shrink-0">
          <span className="text-[18px] font-bold text-white">{currentDay.dayNumber}</span>
        </div>
        <div className="flex-1">
          <h2 className="text-[18px] font-bold text-slate-900">Day {currentDay.dayNumber}</h2>
          <p className="text-[12px] text-slate-400 mt-0.5">
            {format(parseISO(currentDay.date), "EEEE, MMMM d, yyyy")}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveDay(Math.max(1, activeDay - 1))}
            disabled={activeDay === 1}
            className="w-9 h-9 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-30 transition-all flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4 text-slate-600" />
          </button>
          <span className="text-[12px] font-medium text-slate-400 px-1">
            {activeDay}/{ensuredDays.length}
          </span>
          <button
            onClick={() => setActiveDay(Math.min(ensuredDays.length, activeDay + 1))}
            disabled={activeDay === ensuredDays.length}
            className="w-9 h-9 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-30 transition-all flex items-center justify-center"
          >
            <ChevronRightIcon className="h-4 w-4 text-slate-600" />
          </button>
        </div>
      </div>

      {/* Activities */}
      <div className="space-y-2.5 mb-6">
        {currentDay.activities.length === 0 ? (
          <div className="text-center py-16 rounded-2xl border-2 border-dashed border-slate-200">
            <Calendar className="h-8 w-8 mx-auto mb-2 text-slate-300" />
            <p className="text-[13px] font-medium text-slate-400">No activities yet</p>
            <p className="text-[12px] text-slate-300 mt-0.5">
              Use the buttons below to add your first item
            </p>
          </div>
        ) : (
          currentDay.activities.map((act, ai) => (
            <ActivityItem
              key={act.id}
              activity={act}
              onChange={(updated) => updateActivity(currentDay.dayNumber, act.id, updated)}
              onRemove={() => removeActivity(currentDay.dayNumber, act.id)}
              onPickVendor={() => {
                const dayIdx = ensuredDays.findIndex((d) => d.dayNumber === currentDay.dayNumber);
                setModalCtx({ dayIdx, actIdx: ai });
                setModalType((act.type as ItineraryReservation["type"]) ?? "activity");
              }}
            />
          ))
        )}
      </div>

      {/* Add buttons */}
      <div>
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.12em] mb-2.5">
          Add to day {currentDay.dayNumber}
        </p>
        <div className="flex flex-wrap gap-2">
          {RESERVATION_TYPES.map((def) => (
            <button
              key={def.type}
              onClick={() => addActivity(def.type)}
              className={cn(
                "inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border text-[12px] font-semibold transition-all hover:shadow-sm",
                def.bg,
                def.border,
                def.color
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              {def.label}
            </button>
          ))}
          <button
            onClick={() => addActivity("custom")}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200 text-[12px] font-semibold text-slate-500 hover:border-slate-300 hover:bg-slate-50 transition-all bg-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Note
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-screen overflow-hidden bg-[#f7f8fc] font-sans">
      {sidebar}

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="h-12 flex items-center justify-between px-6 border-b border-slate-200 bg-white flex-shrink-0">
          <div className="flex items-center gap-2 text-[12px] text-slate-400">
            <button
              onClick={() => router.push("/itinerary/all")}
              className="hover:text-blue-600 cursor-pointer font-medium transition-colors"
            >
              My trips
            </button>
            <ChevronRightIcon className="h-3.5 w-3.5" />
            <span className="font-semibold text-slate-700 truncate max-w-52">
              {itinerary.title}
            </span>
          </div>

          {section === "itinerary" && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 bg-slate-100 rounded-lg px-3 py-1.5">
              <Calendar className="h-3.5 w-3.5 text-blue-500" />
              Day {activeDay} of {ensuredDays.length}
            </div>
          )}
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-8 py-8">
            {section === "overview"  && overviewContent}
            {section === "itinerary" && itineraryContent}
            {section === "pricing"   && <PricingPanel itinerary={itinerary} />}
          </div>
        </div>
      </div>

      {modalType && (
        <ReservationModal
          type={modalType}
          onClose={() => { setModalType(null); setModalCtx(null); }}
          onSelect={handleReservationSelect}
        />
      )}
    </div>
  );
}