"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Calendar, MapPin, FileText, DollarSign,
  Plus, X, Hotel, Bus, Plane, UserCheck, Compass,
  FileKey, Clock, Edit2, Loader2, ArrowLeft,
  ChevronLeft, ChevronRight as ChevronRightIcon, Search,
  Navigation, Bookmark, LayoutList, Banknote, MoreHorizontal,
} from "lucide-react";
import { format, parseISO, eachDayOfInterval } from "date-fns";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary, ItineraryReservation, ItineraryDayActivity, ItineraryDay } from "@/lib/api/itineraryApi";
import { vendorApi } from "@/lib/api/vendorApi";
import { serviceApi } from "@/lib/api/serviceApi";
import { apiClient } from "@/lib/api/client";

type SidebarSection = "overview" | "itinerary" | "pricing";

const RESERVATION_TYPES = [
  { type: "hotel",     label: "Hotel",     Icon: Hotel,     color: "text-amber-600",  bg: "bg-amber-50",   border: "border-amber-200"  },
  { type: "transport", label: "Transport", Icon: Bus,       color: "text-sky-600",    bg: "bg-sky-50",     border: "border-sky-200"    },
  { type: "airline",   label: "Airline",   Icon: Plane,     color: "text-violet-600", bg: "bg-violet-50",  border: "border-violet-200" },
  { type: "guide",     label: "Guide",     Icon: UserCheck, color: "text-emerald-600",bg: "bg-emerald-50", border: "border-emerald-200"},
  { type: "activity",  label: "Activity",  Icon: Compass,   color: "text-blue-600",   bg: "bg-blue-50",    border: "border-blue-200"   },
  { type: "permit",    label: "Permit",    Icon: FileKey,   color: "text-rose-600",   bg: "bg-rose-50",    border: "border-rose-200"   },
] as const;

const ACTIVITY_TYPE_ICONS: Record<string, any> = {
  hotel: Hotel, transport: Bus, airline: Plane,
  guide: UserCheck, activity: Compass, permit: FileKey, custom: FileText,
};
const ACTIVITY_TYPE_COLORS: Record<string, string> = {
  hotel: "text-amber-600", transport: "text-sky-600", airline: "text-violet-600",
  guide: "text-emerald-600", activity: "text-blue-600", permit: "text-rose-600", custom: "text-slate-400",
};
const ACTIVITY_TYPE_BG: Record<string, string> = {
  hotel: "bg-amber-50", transport: "bg-sky-50", airline: "bg-violet-50",
  guide: "bg-emerald-50", activity: "bg-blue-50", permit: "bg-rose-50", custom: "bg-slate-50",
};

function uuid() { return crypto.randomUUID(); }

async function fetchHotels(page = 1, search = "") {
  const all = await vendorApi.list({ search });
  const hotels = all.filter((v: any) => v.category?.name?.toLowerCase().includes("hotel") || v.category?.name?.toLowerCase().includes("lodge") || v.category?.name?.toLowerCase().includes("resort"));
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: hotels.slice(start, start + perPage), total: hotels.length };
}
async function fetchVendorsByType(type: string, page = 1, search = "") {
  const all = await vendorApi.list({ search });
  const filtered = all.filter((v: any) => v.category?.name?.toLowerCase().includes(type.toLowerCase()));
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}
async function fetchServices(categoryKeyword: string, page = 1, search = "") {
  const all = await serviceApi.list({ search });
  const filtered = all.filter((s: any) => s.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()));
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}
async function fetchActivities(page = 1, search = "") {
  const res = await apiClient.get("/inventory/activities").then(r => r.data).catch(() => []);
  const items: any[] = Array.isArray(res) ? res : [];
  const filtered = search ? items.filter(a => a.productName?.toLowerCase().includes(search.toLowerCase())) : items;
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}

// ── Reservation Modal ─────────────────────────────────────────────────────────

function ReservationModal({ type, onClose, onSelect }: {
  type: ItineraryReservation["type"]; onClose: () => void; onSelect: (item: any) => void;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page,  setPage]  = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const def = RESERVATION_TYPES.find(r => r.type === type) ?? RESERVATION_TYPES[0];

  const load = useCallback(async (p: number, q: string) => {
    setLoading(true);
    try {
      let res: any;
      if (type === "hotel")         res = await fetchHotels(p, q);
      else if (type === "transport") res = await fetchVendorsByType("transport", p, q);
      else if (type === "airline")   res = await fetchServices("airline", p, q);
      else if (type === "guide")     res = await fetchServices("guide", p, q);
      else if (type === "permit")    res = await fetchServices("permit", p, q);
      else if (type === "activity")  res = await fetchActivities(p, q);
      else res = { items: [], total: 0 };
      setItems(res.items); setTotal(res.total);
    } finally { setLoading(false); }
  }, [type]);

  useEffect(() => { load(1, ""); }, [load]);
  const totalPages = Math.ceil(total / 10);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/30">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[76vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className={cn("h-7 w-7 rounded-md flex items-center justify-center", def.bg)}>
              <def.Icon className={cn("h-3.5 w-3.5", def.color)} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Select {def.label}</h2>
              {total > 0 && <p className="text-[10px] text-slate-400">{total} available</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-slate-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text" value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); load(1, e.target.value); }}
              placeholder={`Search ${def.label.toLowerCase()}…`}
              className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-200 bg-slate-50 text-xs placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
            />
          </div>
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-12">
              <def.Icon className={cn("h-8 w-8 mx-auto mb-2 opacity-20", def.color)} />
              <p className="text-xs text-slate-400">No {def.label.toLowerCase()} found</p>
            </div>
          ) : items.map(item => {
            const name = item.name ?? item.productName ?? item.guideName ?? "—";
            const sub  = item.category?.name ?? item.status ?? "";
            return (
              <button key={item.id} onClick={() => onSelect(item)}
                className="w-full text-left px-3.5 py-2.5 rounded-lg border border-slate-100 hover:border-blue-300 hover:bg-blue-50 transition-all group flex items-center justify-between"
              >
                <div>
                  <p className="text-xs font-semibold text-slate-800 group-hover:text-blue-700 transition-colors">{name}</p>
                  {sub && <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>}
                </div>
                <ChevronRightIcon className="h-3.5 w-3.5 text-slate-300 group-hover:text-blue-600 transition-colors shrink-0" />
              </button>
            );
          })}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
            <span className="text-[10px] text-slate-400">{items.length} of {total}</span>
            <div className="flex items-center gap-1.5">
              <button onClick={() => { const p = Math.max(1, page-1); setPage(p); load(p, search); }} disabled={page === 1}
                className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-40 transition-colors">
                <ChevronLeft className="h-3 w-3 text-slate-600" />
              </button>
              <span className="text-[10px] font-semibold text-slate-600">{page}/{totalPages}</span>
              <button onClick={() => { const p = Math.min(totalPages, page+1); setPage(p); load(p, search); }} disabled={page === totalPages}
                className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-40 transition-colors">
                <ChevronRightIcon className="h-3 w-3 text-slate-600" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Explore Carousel ──────────────────────────────────────────────────────────

function ExploreCarousel({ onExploreMore }: { onExploreMore: (type: string) => void }) {
  const [hotels, setHotels] = useState<any[]>([]);
  useEffect(() => { fetchHotels(1, "").then(r => setHotels(r.items.slice(0, 8))); }, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold text-slate-700">Hotels & Lodges</h3>
        <button onClick={() => onExploreMore("hotel")} className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 transition-colors">
          Browse all
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: "none" }}>
        {hotels.length === 0 ? (
          [1,2,3,4].map(i => <div key={i} className="shrink-0 w-36 h-20 rounded-lg bg-slate-100 animate-pulse" />)
        ) : hotels.map(h => (
          <div key={h.id}
            className="shrink-0 w-40 rounded-lg border border-slate-200 bg-white p-3 hover:border-blue-300 hover:shadow-sm transition-all cursor-pointer group"
          >
            <div className="h-7 w-7 rounded-md bg-amber-50 flex items-center justify-center mb-2">
              <Hotel className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <p className="text-[11px] font-semibold text-slate-800 leading-tight line-clamp-2 group-hover:text-blue-700 transition-colors">{h.name}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">{h.category?.name ?? "Hotel"}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Activity Item ─────────────────────────────────────────────────────────────

function ActivityItem({ activity, onChange, onRemove, onPickVendor }: {
  activity: ItineraryDayActivity;
  onChange: (a: ItineraryDayActivity) => void;
  onRemove: () => void;
  onPickVendor: () => void;
}) {
  const [editing, setEditing] = useState(!activity.title || activity.title.startsWith("New "));
  const Icon      = ACTIVITY_TYPE_ICONS[activity.type] ?? FileText;
  const iconColor = ACTIVITY_TYPE_COLORS[activity.type] ?? "text-slate-400";
  const iconBg    = ACTIVITY_TYPE_BG[activity.type] ?? "bg-slate-50";

  return (
    <div className="group flex gap-3 py-3 px-3.5 rounded-lg border border-slate-200 hover:border-blue-200 bg-white hover:shadow-sm transition-all">
      <div className={cn("h-7 w-7 rounded-md flex items-center justify-center shrink-0 mt-0.5", iconBg)}>
        <Icon className={cn("h-3.5 w-3.5", iconColor)} />
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        {editing ? (
          <input autoFocus value={activity.title}
            onChange={e => onChange({ ...activity, title: e.target.value })}
            onBlur={() => setEditing(false)}
            placeholder="Activity title…"
            className="w-full text-xs font-semibold bg-transparent border-b border-blue-400 focus:outline-none text-slate-800 placeholder:text-slate-400 pb-0.5"
          />
        ) : (
          <button onClick={() => setEditing(true)} className="text-xs font-semibold text-slate-800 text-left hover:text-blue-700 transition-colors flex items-center gap-1.5">
            {activity.title || "Untitled"}
            <Edit2 className="h-2.5 w-2.5 opacity-0 group-hover:opacity-40 transition-opacity" />
          </button>
        )}

        {activity.refName && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5">
            <Icon className="h-2.5 w-2.5" />{activity.refName}
          </span>
        )}

        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3 w-3 text-slate-400" />
            <input type="time" value={activity.time ?? ""}
              onChange={e => onChange({ ...activity, time: e.target.value || null })}
              className="text-[11px] text-slate-500 bg-transparent border-none focus:outline-none w-24"
            />
          </div>
          {activity.type === "activity" && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Sell</span>
                <input type="number" value={activity.sellingPrice ?? ""}
                  onChange={e => onChange({ ...activity, sellingPrice: e.target.value ? Number(e.target.value) : null })}
                  placeholder="0"
                  className="w-16 text-[11px] text-slate-600 bg-transparent border-b border-slate-200 focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Agent</span>
                <input type="number" value={activity.agentPrice ?? ""}
                  onChange={e => onChange({ ...activity, agentPrice: e.target.value ? Number(e.target.value) : null })}
                  placeholder="0"
                  className="w-16 text-[11px] text-slate-600 bg-transparent border-b border-slate-200 focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
            </div>
          )}
        </div>

        <textarea value={activity.notes ?? ""}
          onChange={e => onChange({ ...activity, notes: e.target.value || null })}
          placeholder="Add notes…"
          rows={1}
          className="w-full text-[11px] text-slate-500 bg-transparent resize-none focus:outline-none placeholder:text-slate-300"
        />
      </div>

      <div className="flex flex-col items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
        <button onClick={onRemove} className="p-1 rounded hover:bg-red-50 text-slate-300 hover:text-red-400 transition-colors">
          <X className="h-3 w-3" />
        </button>
        <button onClick={onPickVendor} className="p-1 rounded hover:bg-blue-50 text-slate-300 hover:text-blue-600 transition-colors">
          <Bookmark className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

// ── Notes Section ─────────────────────────────────────────────────────────────

function NotesSection({ lists, onChange }: {
  lists: { id: string; title: string; items: { id: string; content: string }[] }[];
  onChange: (lists: any) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-700">Notes</h3>
        <button onClick={() => onChange([...lists, { id: uuid(), title: "New List", items: [] }])}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 transition-colors">
          <Plus className="h-3 w-3" />New list
        </button>
      </div>
      {lists.map((list, li) => (
        <div key={list.id} className="rounded-lg border border-slate-200 bg-white p-3.5">
          <input value={list.title}
            onChange={e => onChange(lists.map((l, i) => i === li ? { ...l, title: e.target.value } : l))}
            className="w-full text-xs font-semibold text-slate-800 bg-transparent border-none focus:outline-none mb-2.5"
          />
          <div className="space-y-1.5">
            {list.items.map((item, ii) => (
              <div key={item.id} className="flex items-center gap-2 group/item">
                <div className="h-1 w-1 rounded-full bg-blue-500 shrink-0" />
                <input value={item.content}
                  onChange={e => onChange(lists.map((l, li2) => li2 === li ? {
                    ...l, items: l.items.map((it, ii2) => ii2 === ii ? { ...it, content: e.target.value } : it)
                  } : l))}
                  className="flex-1 text-xs text-slate-700 bg-transparent border-none focus:outline-none"
                  placeholder="List item…"
                />
                <button onClick={() => onChange(lists.map((l, li2) => li2 === li ? { ...l, items: l.items.filter((_, ii2) => ii2 !== ii) } : l))}
                  className="opacity-0 group-hover/item:opacity-100 p-0.5 text-slate-300 hover:text-red-400 transition-all">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            <button onClick={() => onChange(lists.map((l, li2) => li2 === li ? { ...l, items: [...l.items, { id: uuid(), content: "" }] } : l))}
              className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-blue-600 transition-colors mt-1">
              <Plus className="h-3 w-3" /> Add item
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Pricing Panel ─────────────────────────────────────────────────────────────

function PricingPanel({ itinerary }: { itinerary: Itinerary }) {
  const reservations = itinerary.reservations ?? [];
  const days = itinerary.days ?? [];

  const activityItems: { name: string; sellingPrice: number | null; agentPrice: number | null }[] = [];
  days.forEach(d => (d.activities ?? []).forEach(a => {
    if (a.type === "activity" && (a.sellingPrice || a.agentPrice)) {
      activityItems.push({ name: a.refName ?? a.title, sellingPrice: a.sellingPrice ?? null, agentPrice: a.agentPrice ?? null });
    }
  }));

  const fmt = (n: number | null | undefined) => n != null ? `NPR ${n.toLocaleString()}` : "—";
  const totalSelling = reservations.reduce((s, r) => s + (r.sellingPrice ?? 0), 0) + activityItems.reduce((s, a) => s + (a.sellingPrice ?? 0), 0);
  const totalAgent   = reservations.reduce((s, r) => s + (r.agentPrice ?? 0), 0) + activityItems.reduce((s, a) => s + (a.agentPrice ?? 0), 0);
  const margin = totalSelling - totalAgent;

  const sections = RESERVATION_TYPES.map(def => ({ ...def, items: reservations.filter(r => r.type === def.type) }));

  if (reservations.length === 0 && activityItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mb-3">
          <Banknote className="h-6 w-6 text-slate-400" />
        </div>
        <h3 className="text-sm font-semibold text-slate-800 mb-1">No pricing yet</h3>
        <p className="text-xs text-slate-400 max-w-xs">Add reservations or activities from the Overview tab to see the cost breakdown here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Selling",   value: fmt(totalSelling), valueClass: "text-blue-700",    bg: "bg-blue-50 border-blue-200"     },
          { label: "Agent",     value: fmt(totalAgent),   valueClass: "text-slate-700",   bg: "bg-slate-50 border-slate-200"   },
          { label: "Margin",    value: fmt(margin),       valueClass: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200" },
        ].map(c => (
          <div key={c.label} className={cn("rounded-lg border p-3.5", c.bg)}>
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-1">{c.label}</p>
            <p className={cn("text-sm font-bold", c.valueClass)}>{c.value}</p>
          </div>
        ))}
      </div>

      {sections.map(sec => {
        if (sec.items.length === 0) return null;
        return (
          <div key={sec.type}>
            <div className="flex items-center gap-2 mb-2">
              <div className={cn("h-6 w-6 rounded-md flex items-center justify-center", sec.bg)}>
                <sec.Icon className={cn("h-3 w-3", sec.color)} />
              </div>
              <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">{sec.label}</h3>
            </div>
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="text-left px-3.5 py-2 font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Item</th>
                    <th className="text-right px-3.5 py-2 font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Selling</th>
                    <th className="text-right px-3.5 py-2 font-semibold text-slate-400 uppercase tracking-wider text-[10px]">Agent</th>
                  </tr>
                </thead>
                <tbody>
                  {sec.items.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors">
                      <td className="px-3.5 py-2.5 font-medium text-slate-800 text-xs">
                        {r.refName}
                        {r.roomType && <span className="text-slate-400 font-normal"> · {r.roomType}</span>}
                        {r.sector   && <span className="text-slate-400 font-normal"> · {r.sector}</span>}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-medium text-slate-800">{fmt(r.sellingPrice)}</td>
                      <td className="px-3.5 py-2.5 text-right text-slate-500">{fmt(r.agentPrice)}</td>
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

// ── Main Plan Page ────────────────────────────────────────────────────────────

export default function PlanPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [saving,    setSaving]    = useState(false);
  const [section,   setSection]   = useState<SidebarSection>("overview");
  const [activeDay, setActiveDay] = useState<number>(1);
  const [modalType, setModalType] = useState<ItineraryReservation["type"] | null>(null);
  const [modalCtx,  setModalCtx]  = useState<{ dayIdx?: number; actIdx?: number } | null>(null);

  const saveTimer = useRef<NodeJS.Timeout | null>(null);

  const autosave = useCallback((updated: Itinerary) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setSaving(true);
      try {
        await itineraryApi.update(updated.id, {
          days: updated.days, reservations: updated.reservations,
          noteLists: updated.noteLists, untitledSections: updated.untitledSections,
        });
      } finally { setSaving(false); }
    }, 800);
  }, []);

  const mutate = useCallback((updater: (prev: Itinerary) => Itinerary) => {
    setItinerary(prev => {
      if (!prev) return prev;
      const next = updater(prev);
      autosave(next);
      return next;
    });
  }, [autosave]);

  useEffect(() => {
    itineraryApi.get(id as string).then(it => {
      setItinerary(it); setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen bg-slate-50">
      <div className="flex flex-col items-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        <p className="text-xs text-slate-400">Loading trip…</p>
      </div>
    </div>
  );

  if (!itinerary) return (
    <div className="flex items-center justify-center min-h-screen bg-slate-50">
      <div className="text-center">
        <p className="text-slate-500 text-xs mb-3">Itinerary not found.</p>
        <button onClick={() => router.push("/itinerary")} className="text-blue-700 text-xs font-semibold hover:underline">← Back</button>
      </div>
    </div>
  );

  const allDays: Date[] = itinerary.startDate && itinerary.endDate
    ? eachDayOfInterval({ start: parseISO(itinerary.startDate), end: parseISO(itinerary.endDate) })
    : [];

  const ensuredDays: ItineraryDay[] = allDays.map((date, i) => {
    const dayNum = i + 1;
    const found  = itinerary.days.find(d => d.dayNumber === dayNum);
    return found
      ? { ...found, activities: found.activities ?? [] }
      : { dayNumber: dayNum, date: format(date, "yyyy-MM-dd"), activities: [] };
  });

  const currentDay = ensuredDays.find(d => d.dayNumber === activeDay);

  const addActivity = (type: ItineraryDayActivity["type"]) => {
    mutate(prev => ({
      ...prev,
      days: ensuredDays.map(d =>
        d.dayNumber === activeDay
          ? { ...d, activities: [...d.activities, { id: uuid(), type, title: type === "custom" ? "New note" : `New ${type}` }] }
          : d
      ),
    }));
  };

  const updateActivity = (dayNum: number, actId: string, updated: ItineraryDayActivity) => {
    mutate(prev => ({
      ...prev,
      days: ensuredDays.map(d =>
        d.dayNumber === dayNum ? { ...d, activities: d.activities.map(a => a.id === actId ? updated : a) } : d
      ),
    }));
  };

  const removeActivity = (dayNum: number, actId: string) => {
    mutate(prev => ({
      ...prev,
      days: ensuredDays.map(d =>
        d.dayNumber === dayNum ? { ...d, activities: d.activities.filter(a => a.id !== actId) } : d
      ),
    }));
  };

  const handleReservationSelect = (item: any) => {
    if (!modalType) return;
    const name = item.name ?? item.productName ?? item.guideName ?? "—";
    if (modalCtx?.dayIdx !== undefined && modalCtx?.actIdx !== undefined) {
      const day = ensuredDays[modalCtx.dayIdx];
      const act = day.activities[modalCtx.actIdx];
      updateActivity(day.dayNumber, act.id, { ...act, refId: item.id, refName: name, type: modalType });
    } else {
      mutate(prev => ({
        ...prev,
        reservations: [...prev.reservations, {
          type: modalType, refId: item.id, refName: name,
          sellingPrice: item.sellingPrice ?? null, agentPrice: item.agentPrice ?? null,
        }],
      }));
    }
    setModalType(null); setModalCtx(null);
  };

  const NAV_ITEMS = [
    { id: "overview"  as SidebarSection, label: "Overview",  Icon: Navigation },
    { id: "itinerary" as SidebarSection, label: "Itinerary", Icon: LayoutList },
    { id: "pricing"   as SidebarSection, label: "Pricing",   Icon: Banknote   },
  ];

  const sidebar = (
    <aside className="w-52 shrink-0 border-r border-slate-200 bg-white flex flex-col h-full">
      {/* Trip info */}
      <div className="px-4 py-3.5 border-b border-slate-100">
        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-0.5">Trip</p>
        <h2 className="text-xs font-bold text-slate-900 truncate">{itinerary.title}</h2>
        <p className="text-[10px] text-slate-400 mt-0.5">
          {format(parseISO(itinerary.startDate), "MMM d")} – {format(parseISO(itinerary.endDate), "MMM d, yyyy")}
        </p>
      </div>

      {/* Nav */}
      <nav className="p-2 space-y-0.5">
        {NAV_ITEMS.map(item => (
          <button key={item.id} onClick={() => setSection(item.id)}
            className={cn(
              "w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium transition-all text-left",
              section === item.id
                ? "bg-blue-700 text-white"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            )}
          >
            <item.Icon className="h-3.5 w-3.5 shrink-0" />
            {item.label}
          </button>
        ))}
      </nav>

      {/* Day list */}
      {section === "itinerary" && (
        <div className="flex-1 overflow-y-auto px-2 pt-1 pb-2 space-y-0.5 border-t border-slate-100 mt-1">
          {ensuredDays.map(d => (
            <button key={d.dayNumber} onClick={() => setActiveDay(d.dayNumber)}
              className={cn(
                "w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-left transition-all",
                activeDay === d.dayNumber ? "bg-blue-50 border border-blue-200" : "hover:bg-slate-50 border border-transparent"
              )}
            >
              <div className={cn(
                "h-5 w-5 rounded flex items-center justify-center text-[10px] font-bold shrink-0",
                activeDay === d.dayNumber ? "bg-blue-700 text-white" : "bg-slate-200 text-slate-500"
              )}>{d.dayNumber}</div>
              <div>
                <div className={cn("text-[11px] font-semibold", activeDay === d.dayNumber ? "text-blue-700" : "text-slate-700")}>
                  Day {d.dayNumber}
                </div>
                <div className="text-[10px] text-slate-400">{format(parseISO(d.date), "EEE, MMM d")}</div>
              </div>
              {d.activities.length > 0 && (
                <span className="ml-auto text-[9px] font-bold text-slate-400 bg-slate-100 rounded-full px-1.5 py-0.5">
                  {d.activities.length}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </aside>
  );

  const overviewContent = (
    <div className="space-y-5">
      {/* Header band */}
      <div className="rounded-xl bg-blue-700 p-5 text-white">
        <p className="text-[10px] font-semibold uppercase tracking-widest opacity-60 mb-1">Trip to</p>
        <h1 className="text-base font-bold mb-1.5">{itinerary.title}</h1>
        <div className="flex items-center gap-3 text-xs opacity-80">
          <span>{format(parseISO(itinerary.startDate), "MMM d")} – {format(parseISO(itinerary.endDate), "MMM d, yyyy")}</span>
          <span className="bg-white/20 rounded px-2 py-0.5 text-[10px] font-semibold">
            {itinerary.totalDays}D / {itinerary.totalNights}N
          </span>
        </div>
      </div>

      {/* Explore */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <ExploreCarousel onExploreMore={t => { setModalType(t as any); setModalCtx(null); }} />
      </div>

      {/* Reservations */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-xs font-semibold text-slate-700 mb-3">Reservations</h2>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {RESERVATION_TYPES.map(def => (
            <button key={def.type} onClick={() => { setModalType(def.type); setModalCtx(null); }}
              className={cn("flex flex-col items-center gap-1.5 p-2.5 rounded-lg border-2 transition-all", def.bg, def.border, "hover:shadow-sm")}>
              <def.Icon className={cn("h-4 w-4", def.color)} />
              <span className="text-[10px] font-semibold text-slate-600 text-center">{def.label}</span>
            </button>
          ))}
        </div>

        {(itinerary.reservations ?? []).length > 0 && (
          <div className="space-y-1.5 pt-2.5 border-t border-slate-100">
            {(itinerary.reservations ?? []).map((r, i) => {
              const def = RESERVATION_TYPES.find(d => d.type === r.type);
              if (!def) return null;
              return (
                <div key={i} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-100 hover:border-blue-200 bg-white group transition-all">
                  <div className={cn("h-7 w-7 rounded-md flex items-center justify-center shrink-0", def.bg)}>
                    <def.Icon className={cn("h-3.5 w-3.5", def.color)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">{r.refName}</p>
                    <p className="text-[10px] text-slate-400">{def.label}</p>
                  </div>
                  {r.sellingPrice && (
                    <span className="text-[11px] font-semibold text-slate-700 shrink-0">NPR {r.sellingPrice.toLocaleString()}</span>
                  )}
                  <button
                    onClick={() => mutate(prev => ({ ...prev, reservations: prev.reservations.filter((_, ii) => ii !== i) }))}
                    className="p-1 rounded text-slate-300 hover:text-red-400 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Notes */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <NotesSection
          lists={itinerary.noteLists ?? []}
          onChange={lists => mutate(prev => ({ ...prev, noteLists: lists }))}
        />
      </div>

      {/* Custom sections */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-semibold text-slate-700">Custom Sections</h2>
          <button
            onClick={() => mutate(prev => ({
              ...prev,
              untitledSections: [...(prev.untitledSections ?? []), { id: uuid(), title: "e.g. Restaurants", lists: [] }]
            }))}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 transition-colors"
          >
            <Plus className="h-3 w-3" /> New section
          </button>
        </div>
        {(itinerary.untitledSections ?? []).map((sec, si) => (
          <div key={sec.id} className="mb-3 rounded-lg border border-slate-200 p-3.5">
            <input value={sec.title}
              onChange={e => mutate(prev => ({
                ...prev,
                untitledSections: (prev.untitledSections ?? []).map((s, i) => i === si ? { ...s, title: e.target.value } : s)
              }))}
              className="w-full text-xs font-semibold text-slate-800 bg-transparent border-none focus:outline-none mb-2.5"
              placeholder="Section title…"
            />
            <NotesSection
              lists={sec.lists}
              onChange={lists => mutate(prev => ({
                ...prev,
                untitledSections: (prev.untitledSections ?? []).map((s, i) => i === si ? { ...s, lists } : s)
              }))}
            />
          </div>
        ))}
        {(itinerary.untitledSections ?? []).length === 0 && (
          <p className="text-[11px] text-slate-400 text-center py-3">Add custom sections like restaurants, packing lists, or contacts.</p>
        )}
      </div>
    </div>
  );

  const itineraryContent = currentDay ? (
    <div>
      <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-200">
        <div className="h-9 w-9 rounded-lg bg-blue-700 flex items-center justify-center">
          <span className="text-sm font-bold text-white">{currentDay.dayNumber}</span>
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Day {currentDay.dayNumber}</h2>
          <p className="text-[11px] text-slate-400">{format(parseISO(currentDay.date), "EEEE, MMMM d, yyyy")}</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button onClick={() => setActiveDay(Math.max(1, activeDay - 1))} disabled={activeDay === 1}
            className="p-1.5 rounded-md border border-slate-200 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-30 transition-all">
            <ChevronLeft className="h-3.5 w-3.5 text-slate-600" />
          </button>
          <button onClick={() => setActiveDay(Math.min(ensuredDays.length, activeDay + 1))} disabled={activeDay === ensuredDays.length}
            className="p-1.5 rounded-md border border-slate-200 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-30 transition-all">
            <ChevronRightIcon className="h-3.5 w-3.5 text-slate-600" />
          </button>
        </div>
      </div>

      <div className="space-y-1.5 mb-4">
        {currentDay.activities.length === 0 && (
          <div className="text-center py-10 rounded-lg border-2 border-dashed border-slate-200">
            <Calendar className="h-6 w-6 mx-auto mb-1.5 text-slate-300" />
            <p className="text-xs text-slate-400">No activities yet. Add one below.</p>
          </div>
        )}
        {currentDay.activities.map((act, ai) => (
          <ActivityItem
            key={act.id}
            activity={act}
            onChange={updated => updateActivity(currentDay.dayNumber, act.id, updated)}
            onRemove={() => removeActivity(currentDay.dayNumber, act.id)}
            onPickVendor={() => {
              const dayIdx = ensuredDays.findIndex(d => d.dayNumber === currentDay.dayNumber);
              setModalCtx({ dayIdx, actIdx: ai });
              setModalType((act.type as any) ?? "activity");
            }}
          />
        ))}
      </div>

      <div>
        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-2">Add to day</p>
        <div className="flex flex-wrap gap-1.5">
          {RESERVATION_TYPES.map(def => (
            <button key={def.type} onClick={() => addActivity(def.type)}
              className={cn(
                "inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-medium transition-all",
                def.bg, def.border, def.color, "hover:shadow-sm"
              )}
            >
              <Plus className="h-2.5 w-2.5" />{def.label}
            </button>
          ))}
          <button onClick={() => addActivity("custom")}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 text-[11px] font-medium text-slate-500 hover:border-slate-300 hover:bg-slate-50 transition-all bg-white"
          >
            <Plus className="h-2.5 w-2.5" />Custom
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="flex h-[calc(100vh-52px)] overflow-hidden bg-slate-50 font-sans">
      {sidebar}

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="h-11 flex items-center justify-between px-5 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <button onClick={() => router.push("/itinerary/all")}
              className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <span className="hover:text-blue-700 cursor-pointer transition-colors" onClick={() => router.push("/itinerary/all")}>My trips</span>
              <span>/</span>
              <span className="font-semibold text-slate-700 truncate max-w-48">{itinerary.title}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {saving && (
              <span className="flex items-center gap-1 text-[10px] text-slate-400">
                <Loader2 className="h-2.5 w-2.5 animate-spin" />Saving
              </span>
            )}
            {!saving && <span className="text-[10px] text-slate-400">Saved</span>}
            <span className={cn(
              "text-[10px] font-semibold px-2 py-0.5 rounded uppercase tracking-wider",
              itinerary.status === "confirmed" ? "bg-emerald-100 text-emerald-700" :
              itinerary.status === "cancelled" ? "bg-red-100 text-red-600" :
              "bg-slate-100 text-slate-500"
            )}>
              {itinerary.status}
            </span>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-6 py-7">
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