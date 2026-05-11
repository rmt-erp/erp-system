"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  MapPin, FileText, Plus, X, Hotel, Bus, Plane, UserCheck, Compass,
  FileKey, Clock, Edit2, Loader2, ArrowLeft,
  ChevronLeft, ChevronRight as ChevronRightIcon, Search,
  Bookmark, Banknote, Calendar, TrendingUp,
  LayoutList, Navigation, Receipt, Globe, CheckCircle, StickyNote,
  AlignLeft, Save, ChevronDown, GripVertical, Sunset, Mountain,
  Coffee, Utensils, Camera, Car, Train, Ship,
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

// ─── Constants ────────────────────────────────────────────────────────────────

const RESERVATION_TYPES = [
  { type: "hotel"     as const, label: "Hotel",     Icon: Hotel,     accent: "#f59e0b", bg: "bg-amber-50",   border: "border-amber-200",  text: "text-amber-700",   dot: "bg-amber-400"   },
  { type: "transport" as const, label: "Transport", Icon: Bus,       accent: "#0ea5e9", bg: "bg-sky-50",     border: "border-sky-200",    text: "text-sky-700",     dot: "bg-sky-400"     },
  { type: "airline"   as const, label: "Airline",   Icon: Plane,     accent: "#8b5cf6", bg: "bg-violet-50",  border: "border-violet-200", text: "text-violet-700",  dot: "bg-violet-400"  },
  { type: "guide"     as const, label: "Guide",     Icon: UserCheck, accent: "#10b981", bg: "bg-emerald-50", border: "border-emerald-200",text: "text-emerald-700", dot: "bg-emerald-400" },
  { type: "activity"  as const, label: "Activity",  Icon: Compass,   accent: "#3b82f6", bg: "bg-blue-50",    border: "border-blue-200",   text: "text-blue-700",    dot: "bg-blue-400"    },
  { type: "permit"    as const, label: "Permit",    Icon: FileKey,   accent: "#ef4444", bg: "bg-rose-50",    border: "border-rose-200",   text: "text-rose-700",    dot: "bg-rose-400"    },
] as const;

const ACTIVITY_TYPE_META: Record<string, { Icon: React.ComponentType<{ className?: string }>; color: string; bg: string; border: string; dot: string }> = {
  hotel:     { Icon: Hotel,     color: "text-amber-700",   bg: "bg-amber-50",   border: "border-amber-200",   dot: "bg-amber-400"   },
  transport: { Icon: Bus,       color: "text-sky-700",     bg: "bg-sky-50",     border: "border-sky-200",     dot: "bg-sky-400"     },
  airline:   { Icon: Plane,     color: "text-violet-700",  bg: "bg-violet-50",  border: "border-violet-200",  dot: "bg-violet-400"  },
  guide:     { Icon: UserCheck, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200", dot: "bg-emerald-400" },
  activity:  { Icon: Compass,   color: "text-blue-700",    bg: "bg-blue-50",    border: "border-blue-200",    dot: "bg-blue-400"    },
  permit:    { Icon: FileKey,   color: "text-rose-700",    bg: "bg-rose-50",    border: "border-rose-200",    dot: "bg-rose-400"    },
  custom:    { Icon: StickyNote,color: "text-slate-500",   bg: "bg-slate-100",  border: "border-slate-200",   dot: "bg-slate-400"   },
};

function uuid(): string { return crypto.randomUUID(); }

// ─── Price extractors ─────────────────────────────────────────────────────────

function extractPrices(
  type: ItineraryReservation["type"],
  item: any,
): { sellingPrice: number | null; agentPrice: number | null } {
  const nil = { sellingPrice: null, agentPrice: null };
  try {
    if (type === "hotel") {
      const rates: any[] = item.roomTypeRates ?? [];
      if (!rates.length) return nil;
      const first = rates[0];
      const season = first.seasons?.[0];
      const fitMap  = season?.fit ?? first.fit ?? {};
      const nettMap = season?.nettPayable ?? first.nettPayable ?? {};
      const fitVal  = Object.values(fitMap)[0]  as number | undefined;
      const nettVal = Object.values(nettMap)[0] as number | undefined;
      return { sellingPrice: fitVal != null ? Number(fitVal) : null, agentPrice: nettVal != null ? Number(nettVal) : null };
    }
    if (type === "transport") {
      const rates: any[] = item.transportVendorRates ?? [];
      if (!rates.length) return nil;
      const first = rates[0];
      return { sellingPrice: first.totalUsd != null ? Number(first.totalUsd) : null, agentPrice: first.baseRate != null ? Number(first.baseRate) : null };
    }
    if (type === "airline") {
      const av2 = item.airlineV2 ?? item.AirlineV2;
      const sector = av2?.sectors?.[0];
      if (!sector) return nil;
      return { sellingPrice: sector.economySellingNPR != null ? Number(sector.economySellingNPR) : null, agentPrice: sector.commissionSellingNPR != null ? Number(sector.commissionSellingNPR) : null };
    }
    if (type === "guide") {
      const rates: any[] = item.guideStaffRates ?? [];
      if (!rates.length) return nil;
      const first = rates[0];
      return { sellingPrice: first.totalNpr != null ? Number(first.totalNpr) : null, agentPrice: first.paymentPerDay != null ? Number(first.paymentPerDay) : null };
    }
    if (type === "permit") {
      const rates: any[] = item.permitRates ?? [];
      if (!rates.length) return nil;
      const first = rates[0];
      return { sellingPrice: first.totalNpr != null ? Number(first.totalNpr) : null, agentPrice: first.basePrice != null ? Number(first.basePrice) : null };
    }
    if (type === "activity") {
      return { sellingPrice: item.sellingPrice != null ? Number(item.sellingPrice) : null, agentPrice: item.agentPrice != null ? Number(item.agentPrice) : null };
    }
  } catch { /* swallow */ }
  return nil;
}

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
  const res = await apiClient.get("/inventory/activities").then((r: any) => r.data).catch(() => []);
  const items: any[] = Array.isArray(res) ? res : [];
  const filtered = search ? items.filter(a => a.productName?.toLowerCase().includes(search.toLowerCase())) : items;
  const perPage = 10; const start = (page - 1) * perPage;
  return { items: filtered.slice(start, start + perPage), total: filtered.length };
}

// ─── Reservation Modal ────────────────────────────────────────────────────────

function ReservationModal({
  type, onClose, onSelect,
}: {
  type: ItineraryReservation["type"];
  onClose: () => void;
  onSelect: (item: any) => void;
}) {
  const [items, setItems]   = useState<any[]>([]);
  const [total, setTotal]   = useState(0);
  const [page, setPage]     = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const def = RESERVATION_TYPES.find(r => r.type === type) ?? RESERVATION_TYPES[0];

  const load = useCallback(async (p: number, q: string) => {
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
      setItems(res.items); setTotal(res.total);
    } finally { setLoading(false); }
  }, [type]);

  useEffect(() => { load(1, ""); }, [load]);

  const totalPages = Math.ceil(total / 10);

  const getPriceLabel = (item: any): string | null => {
    const { sellingPrice, agentPrice } = extractPrices(type, item);
    if (sellingPrice != null) return `NPR ${sellingPrice.toLocaleString()}`;
    if (agentPrice != null) return `NPR ${agentPrice.toLocaleString()}`;
    return null;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/20 backdrop-blur-sm">
      <div
        className="bg-white rounded-3xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden border border-slate-100"
        style={{ maxHeight: "80vh" }}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-100">
          <div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center", def.bg, def.border, "border")}>
            <def.Icon className={cn("w-4 h-4", def.text)} />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold text-slate-900">Add {def.label}</h2>
            {total > 0 && <p className="text-[11px] text-slate-400 mt-0.5">{total} available</p>}
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-6 py-3 border-b border-slate-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); load(1, e.target.value); }}
              placeholder={`Search ${def.label.toLowerCase()}…`}
              className="w-full h-9 pl-9 pr-3 text-[13px] bg-slate-50 border border-slate-200 rounded-xl placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:bg-white transition-all"
            />
          </div>
        </div>

        {/* Items list */}
        <div className="flex-1 overflow-y-auto px-6 py-3 space-y-1">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12">
              <def.Icon className={cn("w-8 h-8 mb-3 opacity-20", def.text)} />
              <p className="text-[13px] text-slate-400">No {def.label.toLowerCase()} found</p>
            </div>
          ) : (
            items.map(item => {
              const name  = item.name ?? item.productName ?? item.guideName ?? "—";
              const sub   = item.category?.name ?? item.status ?? "";
              const price = getPriceLabel(item);
              return (
                <button
                  key={item.id}
                  onClick={() => onSelect(item)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-100 hover:border-slate-200 hover:bg-slate-50 transition-all group text-left"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-slate-800 truncate">{name}</p>
                    {sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {price && <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-lg">{price}</span>}
                    <ChevronRightIcon className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 transition-colors" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-3 border-t border-slate-100">
            <span className="text-[11px] text-slate-400">{items.length} of {total}</span>
            <div className="flex items-center gap-1">
              <button onClick={() => { const p = Math.max(1, page - 1); setPage(p); load(p, search); }} disabled={page === 1}
                className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center transition-colors">
                <ChevronLeft className="w-3.5 h-3.5 text-slate-600" />
              </button>
              <span className="text-[11px] font-medium text-slate-600 px-2">{page}/{totalPages}</span>
              <button onClick={() => { const p = Math.min(totalPages, page + 1); setPage(p); load(p, search); }} disabled={page === totalPages}
                className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center transition-colors">
                <ChevronRightIcon className="w-3.5 h-3.5 text-slate-600" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Draggable Activity Card ──────────────────────────────────────────────────

function ActivityCard({
  activity, onChange, onRemove, onPickVendor,
  isDragging, dragHandleProps,
}: {
  activity: ItineraryDayActivity;
  onChange: (a: ItineraryDayActivity) => void;
  onRemove: () => void;
  onPickVendor: () => void;
  isDragging?: boolean;
  dragHandleProps?: React.HTMLAttributes<HTMLDivElement>;
}) {
  const [editingTitle, setEditingTitle] = useState(!activity.title || activity.title.startsWith("New "));
  const meta = ACTIVITY_TYPE_META[activity.type] ?? ACTIVITY_TYPE_META.custom;
  const { Icon } = meta;

  return (
    <div className={cn(
      "group relative bg-white rounded-2xl border transition-all duration-200",
      isDragging
        ? "border-slate-300 shadow-xl shadow-slate-200/80 rotate-1 scale-[1.02]"
        : "border-slate-200 hover:border-slate-300 hover:shadow-md hover:shadow-slate-100/80",
    )}>
      {/* Left accent bar */}
      <div className={cn("absolute left-0 top-3 bottom-3 w-0.5 rounded-full", meta.dot)} />

      <div className="flex items-start gap-3 p-4 pl-5">
        {/* Drag handle */}
        <div
          {...dragHandleProps}
          className="flex items-center justify-center w-5 h-5 mt-1 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500 transition-colors shrink-0 opacity-0 group-hover:opacity-100"
        >
          <GripVertical className="w-4 h-4" />
        </div>

        {/* Type icon */}
        <div className={cn("w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5", meta.bg)}>
          <Icon className={cn("w-3.5 h-3.5", meta.color)} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 space-y-2">
          {editingTitle ? (
            <input
              autoFocus
              value={activity.title}
              onChange={e => onChange({ ...activity, title: e.target.value })}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={e => e.key === "Enter" && setEditingTitle(false)}
              placeholder="Activity title…"
              className="w-full text-[14px] font-semibold bg-transparent border-b border-slate-300 focus:border-slate-900 focus:outline-none text-slate-900 placeholder:text-slate-400 pb-0.5 transition-colors"
            />
          ) : (
            <button
              onClick={() => setEditingTitle(true)}
              className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-900 hover:text-slate-600 transition-colors text-left w-full"
            >
              <span className="truncate">{activity.title || "Untitled"}</span>
              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-40 transition-opacity shrink-0" />
            </button>
          )}

          {/* Vendor badge */}
          {activity.refName && (
            <div className={cn("inline-flex items-center gap-1.5 text-[11px] font-medium rounded-lg px-2.5 py-1 border", meta.bg, meta.border, meta.color)}>
              <Icon className="w-3 h-3" />
              {activity.refName}
            </div>
          )}

          {/* Time + prices */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3 h-3 text-slate-400" />
              <input
                type="time"
                value={activity.time ?? ""}
                onChange={e => onChange({ ...activity, time: e.target.value || null })}
                className="text-[12px] text-slate-500 bg-transparent border-none focus:outline-none"
              />
            </div>

            {(activity.refId || activity.type === "activity") && (
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Sell</span>
                  <input
                    type="number"
                    value={activity.sellingPrice ?? ""}
                    onChange={e => onChange({ ...activity, sellingPrice: e.target.value ? Number(e.target.value) : null })}
                    placeholder="0"
                    className="w-20 text-[12px] text-slate-700 bg-transparent border-b border-slate-200 focus:border-slate-900 focus:outline-none transition-colors pb-0.5"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Agent</span>
                  <input
                    type="number"
                    value={activity.agentPrice ?? ""}
                    onChange={e => onChange({ ...activity, agentPrice: e.target.value ? Number(e.target.value) : null })}
                    placeholder="0"
                    className="w-20 text-[12px] text-slate-700 bg-transparent border-b border-slate-200 focus:border-slate-900 focus:outline-none transition-colors pb-0.5"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Notes */}
          <textarea
            value={activity.notes ?? ""}
            onChange={e => onChange({ ...activity, notes: e.target.value || null })}
            placeholder="Add a note…"
            rows={1}
            className="w-full text-[12px] text-slate-400 bg-transparent resize-none focus:outline-none placeholder:text-slate-300 leading-relaxed"
          />
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={onRemove}
            title="Remove"
            className="w-7 h-7 rounded-xl hover:bg-red-50 text-slate-300 hover:text-red-400 transition-all flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onPickVendor}
            title="Link vendor"
            className="w-7 h-7 rounded-xl hover:bg-blue-50 text-slate-300 hover:text-blue-500 transition-all flex items-center justify-center"
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Drag-and-drop activity list ──────────────────────────────────────────────

function DraggableActivityList({
  activities, dayNumber,
  onUpdate, onRemove, onPickVendor,
}: {
  activities: ItineraryDayActivity[];
  dayNumber: number;
  onUpdate: (dayNum: number, actId: string, updated: ItineraryDayActivity) => void;
  onRemove: (dayNum: number, actId: string) => void;
  onPickVendor: (dayIdx: number, actIdx: number, type: ItineraryReservation["type"]) => void;
}) {
  const [dragIndex, setDragIndex]   = useState<number | null>(null);
  const [overIndex, setOverIndex]   = useState<number | null>(null);
  const [localList, setLocalList]   = useState(activities);
  const dragItem                    = useRef<number | null>(null);

  // Keep local in sync with prop changes from outside
  useEffect(() => { setLocalList(activities); }, [activities]);

  const handleDragStart = (idx: number) => {
    dragItem.current = idx;
    setDragIndex(idx);
  };

  const handleDragEnter = (idx: number) => {
    if (dragItem.current === null || dragItem.current === idx) return;
    setOverIndex(idx);

    const next = [...localList];
    const dragged = next.splice(dragItem.current, 1)[0];
    next.splice(idx, 0, dragged);
    dragItem.current = idx;
    setLocalList(next);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setOverIndex(null);
    // Commit reorder: call onUpdate for each item that moved
    localList.forEach((act) => {
      onUpdate(dayNumber, act.id, act);
    });
    dragItem.current = null;
  };

  return (
    <div className="space-y-2.5">
      {localList.map((act, idx) => (
        <div
          key={act.id}
          draggable
          onDragStart={() => handleDragStart(idx)}
          onDragEnter={() => handleDragEnter(idx)}
          onDragEnd={handleDragEnd}
          onDragOver={e => e.preventDefault()}
          className={cn("transition-opacity duration-150", dragIndex === idx ? "opacity-50" : "opacity-100")}
        >
          <ActivityCard
            activity={act}
            onChange={updated => onUpdate(dayNumber, act.id, updated)}
            onRemove={() => onRemove(dayNumber, act.id)}
            onPickVendor={() => onPickVendor(
              // dayIdx is the position in ensuredDays, handled at call site
              idx,
              idx,
              (act.type as ItineraryReservation["type"]) ?? "activity"
            )}
            isDragging={dragIndex === idx}
            dragHandleProps={{ onMouseDown: () => {} }} // visual handle only; real drag via draggable
          />
        </div>
      ))}
    </div>
  );
}

// ─── Notes section ────────────────────────────────────────────────────────────

type NoteList = { id: string; title: string; items: { id: string; content: string }[] };

function NotesSection({ lists: rawLists, onChange }: { lists: NoteList[] | undefined | null; onChange: (lists: NoteList[]) => void }) {
  const lists: NoteList[] = rawLists ?? [];
  return (
    <div className="space-y-3">
      {lists.map((list, li) => (
        <div key={list.id} className="rounded-2xl border border-slate-200 bg-white p-4">
          <input
            value={list.title}
            onChange={e => onChange(lists.map((l, i) => i === li ? { ...l, title: e.target.value } : l))}
            className="w-full text-[13px] font-semibold text-slate-800 bg-transparent border-none focus:outline-none mb-3"
            placeholder="List title…"
          />
          <div className="space-y-2">
            {list.items.map((item, ii) => (
              <div key={item.id} className="flex items-center gap-2.5 group/item">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                <input
                  value={item.content}
                  onChange={e => onChange(lists.map((l, li2) =>
                    li2 === li ? { ...l, items: l.items.map((it, ii2) => ii2 === ii ? { ...it, content: e.target.value } : it) } : l
                  ))}
                  className="flex-1 text-[13px] text-slate-700 bg-transparent border-none focus:outline-none"
                  placeholder="Item…"
                />
                <button
                  onClick={() => onChange(lists.map((l, li2) => li2 === li ? { ...l, items: l.items.filter((_, ii2) => ii2 !== ii) } : l))}
                  className="opacity-0 group-hover/item:opacity-100 text-slate-300 hover:text-red-400 transition-all"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            <button
              onClick={() => onChange(lists.map((l, li2) => li2 === li ? { ...l, items: [...l.items, { id: uuid(), content: "" }] } : l))}
              className="flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-blue-600 transition-colors mt-1"
            >
              <Plus className="w-3 h-3" />Add item
            </button>
          </div>
        </div>
      ))}
      <button
        onClick={() => onChange([...lists, { id: uuid(), title: "New List", items: [] }])}
        className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-700 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />New list
      </button>
    </div>
  );
}

// ─── Pricing Panel ────────────────────────────────────────────────────────────

function PricingPanel({ itinerary }: { itinerary: Itinerary }) {
  const reservations = itinerary.reservations ?? [];
  const days         = itinerary.days ?? [];

  const activityItems: { name: string; sellingPrice: number | null; agentPrice: number | null }[] = [];
  days.forEach(d =>
    (d.activities ?? []).forEach(a => {
      if (a.refId && (a.sellingPrice || a.agentPrice)) {
        activityItems.push({ name: a.refName ?? a.title, sellingPrice: a.sellingPrice ?? null, agentPrice: a.agentPrice ?? null });
      }
    })
  );

  const fmt = (n: number | null | undefined) => n != null ? `NPR ${n.toLocaleString()}` : "—";
  const totalSelling = reservations.reduce((s, r) => s + (r.sellingPrice ?? 0), 0) + activityItems.reduce((s, a) => s + (a.sellingPrice ?? 0), 0);
  const totalAgent   = reservations.reduce((s, r) => s + (r.agentPrice ?? 0), 0)   + activityItems.reduce((s, a) => s + (a.agentPrice ?? 0), 0);
  const margin       = totalSelling - totalAgent;
  const marginPct    = totalSelling > 0 ? Math.round((margin / totalSelling) * 100) : 0;

  if (reservations.length === 0 && activityItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="w-16 h-16 rounded-3xl bg-slate-100 flex items-center justify-center mb-5">
          <Banknote className="w-7 h-7 text-slate-400" />
        </div>
        <h3 className="text-[16px] font-semibold text-slate-800 mb-2">No pricing yet</h3>
        <p className="text-[13px] text-slate-400 max-w-xs leading-relaxed">
          Add reservations or linked activities to see a full cost breakdown.
        </p>
      </div>
    );
  }

  const sections = RESERVATION_TYPES.map(def => ({ ...def, items: reservations.filter(r => r.type === def.type) }));

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total selling", value: fmt(totalSelling), sub: "Client price",      bg: "bg-slate-900",    val: "text-white",         sub2: "text-slate-400" },
          { label: "Agent cost",    value: fmt(totalAgent),   sub: "Your cost",         bg: "bg-white",        val: "text-slate-900",     sub2: "text-slate-400", border: true },
          { label: "Margin",        value: `${marginPct}%`,  sub: fmt(margin),          bg: "bg-emerald-500",  val: "text-white",         sub2: "text-emerald-100" },
        ].map(c => (
          <div key={c.label} className={cn("rounded-2xl p-5", c.bg, c.border ? "border border-slate-200" : "")}>
            <p className={cn("text-[10px] font-bold uppercase tracking-widest mb-2", c.sub2)}>{c.label}</p>
            <p className={cn("text-[18px] font-bold", c.val)}>{c.value}</p>
            <p className={cn("text-[11px] mt-1", c.sub2)}>{c.sub}</p>
          </div>
        ))}
      </div>

      {sections.map(sec => {
        if (!sec.items.length) return null;
        return (
          <div key={sec.type}>
            <div className="flex items-center gap-2 mb-3">
              <div className={cn("w-6 h-6 rounded-lg flex items-center justify-center", sec.bg)}>
                <sec.Icon className={cn("w-3.5 h-3.5", sec.text)} />
              </div>
              <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{sec.label}</h3>
            </div>
            <div className="rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="text-left px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Item</th>
                    <th className="text-right px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Selling</th>
                    <th className="text-right px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Agent</th>
                  </tr>
                </thead>
                <tbody>
                  {sec.items.map((r, i) => (
                    <tr key={i} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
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

      {activityItems.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-6 h-6 rounded-lg bg-blue-50 flex items-center justify-center">
              <Compass className="w-3.5 h-3.5 text-blue-700" />
            </div>
            <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Day Activities</h3>
          </div>
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="text-left px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Item</th>
                  <th className="text-right px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Selling</th>
                  <th className="text-right px-4 py-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Agent</th>
                </tr>
              </thead>
              <tbody>
                {activityItems.map((a, i) => (
                  <tr key={i} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
                    <td className="px-4 py-3 text-[13px] font-medium text-slate-900">{a.name}</td>
                    <td className="px-4 py-3 text-right text-[13px] font-semibold text-slate-800">{fmt(a.sellingPrice)}</td>
                    <td className="px-4 py-3 text-right text-[13px] text-slate-500">{fmt(a.agentPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Status badge ─────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { bg: string; text: string; dot: string }> = {
  confirmed: { bg: "bg-emerald-50",  text: "text-emerald-700",  dot: "bg-emerald-500"  },
  cancelled: { bg: "bg-red-50",      text: "text-red-700",      dot: "bg-red-500"      },
  draft:     { bg: "bg-slate-100",   text: "text-slate-600",    dot: "bg-slate-400"    },
};

const STATUS_OPTIONS: { value: Itinerary["status"]; label: string }[] = [
  { value: "draft",     label: "Draft"     },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

function StatusDropdown({ status, onChange }: { status: Itinerary["status"]; onChange: (s: Itinerary["status"]) => void }) {
  const [open, setOpen] = useState(false);
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={cn("inline-flex items-center gap-2 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl border border-transparent", meta.bg, meta.text)}
      >
        <span className={cn("w-1.5 h-1.5 rounded-full", meta.dot)} />
        {status}
        <ChevronDown className="w-3 h-3 opacity-60" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1.5 z-20 w-36 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden py-1">
            {STATUS_OPTIONS.map(opt => {
              const m = STATUS_META[opt.value];
              return (
                <button
                  key={opt.value}
                  onClick={() => { onChange(opt.value); setOpen(false); }}
                  className={cn("w-full flex items-center gap-2 px-3 py-2 text-[12px] font-semibold hover:bg-slate-50 transition-colors", m.text, status === opt.value && "bg-slate-50")}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full", m.dot)} />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Day thumbnail (sidebar) ──────────────────────────────────────────────────

function DayThumb({ day, isActive, onClick }: {
  day: ItineraryDay & { date: string };
  isActive: boolean;
  onClick: () => void;
}) {
  const actCount = day.activities?.length ?? 0;
  const types    = [...new Set((day.activities ?? []).map(a => a.type))].slice(0, 3);

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all",
        isActive ? "bg-slate-900 text-white" : "hover:bg-slate-100 text-slate-600",
      )}
    >
      <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-[12px] font-bold shrink-0", isActive ? "bg-white/15 text-white" : "bg-slate-200 text-slate-600")}>
        {day.dayNumber}
      </div>
      <div className="flex-1 min-w-0">
        <div className={cn("text-[12px] font-semibold truncate", isActive ? "text-white" : "text-slate-700")}>
          {format(parseISO(day.date), "EEE, MMM d")}
        </div>
        {actCount > 0 && (
          <div className={cn("flex items-center gap-1 mt-0.5", isActive ? "text-slate-400" : "text-slate-400")}>
            {types.map(t => {
              const m = ACTIVITY_TYPE_META[t];
              if (!m) return null;
              return <m.Icon key={t} className={cn("w-2.5 h-2.5", isActive ? "text-white/60" : m.color)} />;
            })}
            <span className={cn("text-[10px]", isActive ? "text-white/50" : "text-slate-400")}>
              {actCount} item{actCount !== 1 ? "s" : ""}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function PlanPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [section, setSection]     = useState<SidebarSection>("overview");
  const [activeDay, setActiveDay] = useState<number>(1);
  const [modalType, setModalType] = useState<ItineraryReservation["type"] | null>(null);
  const [modalCtx, setModalCtx]   = useState<{ dayNumber: number; actIdx: number } | null>(null);
  const [isDirty, setIsDirty]     = useState(false);
  const pendingRef                = useRef<Itinerary | null>(null);

  useEffect(() => {
    itineraryApi.get(id as string)
      .then(it => { setItinerary(it); setLoading(false); })
      .catch(() => setLoading(false));
  }, [id]);

  const saveNow = useCallback(async (override?: Itinerary) => {
    const target = override ?? pendingRef.current ?? itinerary;
    if (!target) return;
    setSaving(true); setSaveError(null);
    try {
      const updated = await itineraryApi.update(target.id, {
        status:           target.status,
        days:             target.days,
        reservations:     target.reservations,
        noteLists:        target.noteLists,
        untitledSections: target.untitledSections,
        notes:            target.notes ?? undefined,
      });
      setItinerary(updated);
      setIsDirty(false);
      setLastSaved(new Date());
      pendingRef.current = null;
    } catch (e: any) {
      setSaveError(e?.message ?? "Save failed");
    } finally {
      setSaving(false); }
  }, [itinerary]);

  const mutate = useCallback((updater: (prev: Itinerary) => Itinerary) => {
    setItinerary(prev => {
      if (!prev) return prev;
      const next = updater(prev);
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
  }, []);

  // ─── keyboard shortcut Ctrl/Cmd+S ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); saveNow(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [saveNow]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-900 flex items-center justify-center">
            <Compass className="w-5 h-5 text-white" />
          </div>
          <p className="text-[13px] text-slate-400">Loading trip…</p>
        </div>
      </div>
    );
  }

  if (!itinerary) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white">
        <div className="text-center">
          <p className="text-slate-500 text-[13px] mb-3">Itinerary not found.</p>
          <button onClick={() => router.push("/itinerary")} className="text-slate-900 font-semibold text-[13px] hover:underline">
            ← Back
          </button>
        </div>
      </div>
    );
  }

  const allDates: Date[] =
    itinerary.startDate && itinerary.endDate
      ? eachDayOfInterval({ start: parseISO(itinerary.startDate), end: parseISO(itinerary.endDate) })
      : [];

  const ensuredDays: ItineraryDay[] = allDates.map((date, i) => {
    const dayNum = i + 1;
    const found  = itinerary.days.find(d => d.dayNumber === dayNum);
    return found
      ? { ...found, activities: found.activities ?? [] }
      : { dayNumber: dayNum, date: format(date, "yyyy-MM-dd"), activities: [] };
  });

  const currentDay = ensuredDays.find(d => d.dayNumber === activeDay);

  // ─── Mutators ──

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
        d.dayNumber === dayNum
          ? { ...d, activities: d.activities.map(a => a.id === actId ? updated : a) }
          : d
      ),
    }));
  };

  const removeActivity = (dayNum: number, actId: string) => {
    mutate(prev => ({
      ...prev,
      days: ensuredDays.map(d =>
        d.dayNumber === dayNum
          ? { ...d, activities: d.activities.filter(a => a.id !== actId) }
          : d
      ),
    }));
  };

  const handleReservationSelect = (item: any) => {
    if (!modalType) return;
    const name = item.name ?? item.productName ?? item.guideName ?? "—";
    const { sellingPrice, agentPrice } = extractPrices(modalType, item);

    if (modalCtx) {
      const day = ensuredDays.find(d => d.dayNumber === modalCtx.dayNumber);
      if (day) {
        const act = day.activities[modalCtx.actIdx];
        if (act) {
          updateActivity(day.dayNumber, act.id, { ...act, refId: item.id, refName: name, type: modalType, sellingPrice, agentPrice });
        }
      }
    } else {
      mutate(prev => ({
        ...prev,
        reservations: [...prev.reservations, { type: modalType, refId: item.id, refName: name, sellingPrice, agentPrice }],
      }));
    }
    setModalType(null);
    setModalCtx(null);
  };

  // ─── Nav items ──

  const NAV_ITEMS: { id: SidebarSection; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "overview",  label: "Overview",  Icon: Globe     },
    { id: "itinerary", label: "Itinerary", Icon: LayoutList },
    { id: "pricing",   label: "Pricing",   Icon: Receipt   },
  ];

  // ─── Trip stats ──

  const totalReservations = (itinerary.reservations ?? []).length;
  const totalActivities   = (itinerary.days ?? []).reduce((s, d) => s + (d.activities?.length ?? 0), 0);
  const totalSelling      = (itinerary.reservations ?? []).reduce((s, r) => s + (r.sellingPrice ?? 0), 0);

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-screen overflow-hidden bg-white font-sans">

      {/* ─── Sidebar ─────────────────────────────────────────────────────────── */}
      <aside className="w-64 shrink-0 border-r border-slate-200 bg-white flex flex-col h-full overflow-hidden">

        {/* Top: back + brand */}
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center gap-2 mb-4">
            <button
              onClick={() => router.push("/itinerary/all")}
              className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[13px] font-bold text-slate-900">Trip Planner</span>
          </div>

          {/* Trip card */}
          <div className="rounded-2xl bg-slate-900 p-4 text-white mb-4">
            <div className="flex items-start justify-between gap-2 mb-3">
              <h2 className="text-[14px] font-bold leading-snug line-clamp-2">{itinerary.title}</h2>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-3">
              <Calendar className="w-3 h-3" />
              {format(parseISO(itinerary.startDate), "MMM d")} – {format(parseISO(itinerary.endDate), "MMM d, yyyy")}
            </div>
            <div className="flex items-center gap-2">
              <StatusDropdown status={itinerary.status} onChange={s => mutate(prev => ({ ...prev, status: s }))} />
              <span className="text-[11px] text-slate-500">{itinerary.totalDays}D / {itinerary.totalNights}N</span>
            </div>
          </div>

          {/* Quick stats */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {[
              { label: "Days",   value: allDates.length },
              { label: "Stops",  value: totalReservations },
              { label: "Tasks",  value: totalActivities },
            ].map(s => (
              <div key={s.label} className="rounded-xl bg-slate-50 border border-slate-100 px-2 py-2 text-center">
                <p className="text-[15px] font-bold text-slate-900">{s.value}</p>
                <p className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Navigation */}
        <div className="px-4 space-y-0.5 pb-3 border-b border-slate-100">
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                "w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold transition-all text-left",
                section === item.id ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800",
              )}
            >
              <item.Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </button>
          ))}
        </div>

        {/* Day list (only visible in itinerary tab) */}
        {section === "itinerary" && (
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-0.5">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2 mb-2">Days</p>
            {ensuredDays.map(d => (
              <DayThumb
                key={d.dayNumber}
                day={d as ItineraryDay & { date: string }}
                isActive={activeDay === d.dayNumber}
                onClick={() => setActiveDay(d.dayNumber)}
              />
            ))}
          </div>
        )}

        {/* Spacer for non-itinerary sections */}
        {section !== "itinerary" && <div className="flex-1" />}

        {/* Save area */}
        <div className="px-4 py-4 border-t border-slate-100 space-y-2">
          <button
            onClick={() => saveNow()}
            disabled={saving || !isDirty}
            className={cn(
              "w-full h-9 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 transition-all",
              isDirty ? "bg-slate-900 hover:bg-slate-700 text-white" : "bg-slate-100 text-slate-400 cursor-not-allowed",
            )}
          >
            {saving
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Saving…</>
              : <><Save className="w-3.5 h-3.5" />{isDirty ? "Save changes" : "All saved"}</>
            }
          </button>

          {saveError && <p className="text-[11px] text-red-500 text-center">{saveError}</p>}
          {lastSaved && !isDirty && (
            <p className="text-[10px] text-slate-400 text-center">Saved at {format(lastSaved, "h:mm a")}</p>
          )}
          {isDirty && !saving && (
            <p className="text-[10px] text-amber-500 font-medium text-center">Unsaved changes · ⌘S</p>
          )}
        </div>
      </aside>

      {/* ─── Main content area ───────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Top bar */}
        <header className="h-12 flex items-center justify-between px-6 border-b border-slate-200 bg-white shrink-0">
          <nav className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <button onClick={() => router.push("/itinerary/all")} className="hover:text-slate-900 font-medium transition-colors">My trips</button>
            <ChevronRightIcon className="w-3.5 h-3.5" />
            <span className="font-semibold text-slate-800 truncate max-w-[220px]">{itinerary.title}</span>
            {section === "itinerary" && (
              <>
                <ChevronRightIcon className="w-3.5 h-3.5" />
                <span className="text-slate-500">Day {activeDay}</span>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2">
            {/* Section pill tabs */}
            <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
              {NAV_ITEMS.map(item => (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all",
                    section === item.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
                  )}
                >
                  <item.Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => saveNow()}
              disabled={saving || !isDirty}
              className={cn(
                "inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl text-[12px] font-semibold transition-all",
                isDirty ? "bg-slate-900 hover:bg-slate-700 text-white" : "bg-slate-100 text-slate-400 cursor-not-allowed",
              )}
            >
              {saving ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Saving…</> : <><Save className="w-3.5 h-3.5" />{isDirty ? "Save" : "Saved"}</>}
            </button>
          </div>
        </header>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto bg-slate-50/50">
          <div className="max-w-2xl mx-auto px-8 py-8">

            {/* ── OVERVIEW ── */}
            {section === "overview" && (
              <div className="space-y-6">

                {/* Reservations card */}
                <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
                  <div className="px-6 py-5 border-b border-slate-100">
                    <h2 className="text-[15px] font-semibold text-slate-900">Reservations</h2>
                    <p className="text-[12px] text-slate-400 mt-0.5">Hotels, flights, guides and permits for this trip</p>
                  </div>

                  {/* Type buttons */}
                  <div className="px-6 py-4 grid grid-cols-3 gap-2 border-b border-slate-100">
                    {RESERVATION_TYPES.map(def => (
                      <button
                        key={def.type}
                        onClick={() => { setModalType(def.type); setModalCtx(null); }}
                        className={cn("flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left transition-all hover:shadow-sm group", def.bg, def.border)}
                      >
                        <def.Icon className={cn("w-3.5 h-3.5 shrink-0", def.text)} />
                        <span className={cn("text-[12px] font-semibold", def.text)}>{def.label}</span>
                        <Plus className="w-3 h-3 text-slate-300 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                      </button>
                    ))}
                  </div>

                  {/* Reservation list */}
                  {(itinerary.reservations ?? []).length > 0 ? (
                    <div className="px-6 py-4 space-y-2">
                      {(itinerary.reservations ?? []).map((r, i) => {
                        const def = RESERVATION_TYPES.find(d => d.type === r.type);
                        if (!def) return null;
                        return (
                          <div key={i} className="flex items-center gap-3 p-3.5 rounded-2xl border border-slate-100 hover:border-slate-200 group transition-all bg-white">
                            <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", def.bg)}>
                              <def.Icon className={cn("w-4 h-4", def.text)} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[13px] font-medium text-slate-900 truncate">{r.refName}</p>
                              <p className="text-[11px] text-slate-400 mt-0.5">{def.label}</p>
                            </div>
                            <div className="text-right shrink-0">
                              {r.sellingPrice != null && (
                                <p className="text-[13px] font-semibold text-slate-700">NPR {r.sellingPrice.toLocaleString()}</p>
                              )}
                              {r.agentPrice != null && (
                                <p className="text-[11px] text-slate-400">Agent: NPR {r.agentPrice.toLocaleString()}</p>
                              )}
                            </div>
                            <button
                              onClick={() => mutate(prev => ({ ...prev, reservations: prev.reservations.filter((_, ii) => ii !== i) }))}
                              className="w-7 h-7 rounded-xl text-slate-300 hover:text-red-400 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-6 py-8 text-center">
                      <div className="w-10 h-10 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
                        <Bookmark className="w-5 h-5 text-slate-400" />
                      </div>
                      <p className="text-[13px] font-medium text-slate-500 mb-1">No reservations yet</p>
                      <p className="text-[12px] text-slate-400">Use the buttons above to add your first reservation.</p>
                    </div>
                  )}
                </div>

                {/* Notes */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6">
                  <div className="flex items-center gap-2 mb-5">
                    <AlignLeft className="w-4 h-4 text-slate-400" />
                    <h2 className="text-[15px] font-semibold text-slate-900">Notes</h2>
                  </div>
                  <NotesSection
                    lists={itinerary.noteLists ?? []}
                    onChange={lists => mutate(prev => ({ ...prev, noteLists: lists }))}
                  />
                </div>

                {/* Custom sections */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6">
                  <div className="flex items-center justify-between mb-5">
                    <h2 className="text-[15px] font-semibold text-slate-900">Custom sections</h2>
                    <button
                      onClick={() => mutate(prev => ({
                        ...prev,
                        untitledSections: [...(prev.untitledSections ?? []), { id: uuid(), title: "e.g. Restaurants", lists: [] }],
                      }))}
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:text-blue-700 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />New section
                    </button>
                  </div>

                  {!(itinerary.untitledSections ?? []).length && (
                    <p className="text-[12px] text-slate-400 text-center py-4">
                      Add custom sections like restaurants, packing lists, or contacts.
                    </p>
                  )}

                  {(itinerary.untitledSections ?? []).map((sec, si) => (
                    <div key={sec.id} className="mb-4 rounded-2xl border border-slate-100 p-4">
                      <div className="flex items-center justify-between mb-3">
                        <input
                          value={sec.title}
                          onChange={e => mutate(prev => ({
                            ...prev,
                            untitledSections: (prev.untitledSections ?? []).map((s, i) => i === si ? { ...s, title: e.target.value } : s),
                          }))}
                          className="flex-1 text-[13px] font-semibold text-slate-800 bg-transparent border-none focus:outline-none"
                          placeholder="Section title…"
                        />
                        <button
                          onClick={() => mutate(prev => ({
                            ...prev,
                            untitledSections: (prev.untitledSections ?? []).filter((_, i) => i !== si),
                          }))}
                          className="w-6 h-6 rounded-lg text-slate-300 hover:text-red-400 transition-colors flex items-center justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <NotesSection
                        lists={sec.lists}
                        onChange={lists => mutate(prev => ({
                          ...prev,
                          untitledSections: (prev.untitledSections ?? []).map((s, i) => i === si ? { ...s, lists } : s),
                        }))}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── ITINERARY ── */}
            {section === "itinerary" && currentDay && (
              <div>
                {/* Day header */}
                <div className="flex items-center gap-4 mb-7">
                  <div className="w-14 h-14 rounded-2xl bg-slate-900 flex items-center justify-center shrink-0">
                    <span className="text-[20px] font-bold text-white">{currentDay.dayNumber}</span>
                  </div>
                  <div className="flex-1">
                    <h2 className="text-[20px] font-bold text-slate-900">
                      {format(parseISO((currentDay as any).date), "EEEE")}
                    </h2>
                    <p className="text-[13px] text-slate-400 mt-0.5">
                      {format(parseISO((currentDay as any).date), "MMMM d, yyyy")}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setActiveDay(Math.max(1, activeDay - 1))}
                      disabled={activeDay === 1}
                      className="w-8 h-8 rounded-xl border border-slate-200 hover:bg-slate-100 disabled:opacity-30 transition-all flex items-center justify-center"
                    >
                      <ChevronLeft className="w-4 h-4 text-slate-600" />
                    </button>
                    <span className="text-[12px] font-medium text-slate-400 w-12 text-center">
                      {activeDay}/{ensuredDays.length}
                    </span>
                    <button
                      onClick={() => setActiveDay(Math.min(ensuredDays.length, activeDay + 1))}
                      disabled={activeDay === ensuredDays.length}
                      className="w-8 h-8 rounded-xl border border-slate-200 hover:bg-slate-100 disabled:opacity-30 transition-all flex items-center justify-center"
                    >
                      <ChevronRightIcon className="w-4 h-4 text-slate-600" />
                    </button>
                  </div>
                </div>

                {/* Activity timeline */}
                {currentDay.activities.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 rounded-3xl border-2 border-dashed border-slate-200 bg-white/50 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
                      <Calendar className="w-6 h-6 text-slate-400" />
                    </div>
                    <p className="text-[14px] font-semibold text-slate-600 mb-1">Day {activeDay} is empty</p>
                    <p className="text-[12px] text-slate-400 mb-5">Add activities, stays, or notes using the buttons below.</p>
                    <div className="flex flex-wrap gap-2 justify-center px-4">
                      {RESERVATION_TYPES.map(def => (
                        <button
                          key={def.type}
                          onClick={() => addActivity(def.type)}
                          className={cn("inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border text-[12px] font-semibold transition-all", def.bg, def.border, def.text)}
                        >
                          <Plus className="w-3 h-3" />{def.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 mb-6">
                    <DraggableActivityList
                      activities={currentDay.activities}
                      dayNumber={currentDay.dayNumber}
                      onUpdate={updateActivity}
                      onRemove={removeActivity}
                      onPickVendor={(_, actIdx, type) => {
                        setModalCtx({ dayNumber: currentDay.dayNumber, actIdx });
                        setModalType(type);
                      }}
                    />
                  </div>
                )}

                {/* Add activity bar */}
                {currentDay.activities.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">
                      Add to day {activeDay}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {RESERVATION_TYPES.map(def => (
                        <button
                          key={def.type}
                          onClick={() => addActivity(def.type)}
                          className={cn("inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border text-[12px] font-semibold transition-all hover:shadow-sm", def.bg, def.border, def.text)}
                        >
                          <Plus className="w-3 h-3" />{def.label}
                        </button>
                      ))}
                      <button
                        onClick={() => addActivity("custom")}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-slate-200 text-[12px] font-semibold text-slate-500 hover:border-slate-300 hover:bg-slate-50 transition-all bg-white"
                      >
                        <Plus className="w-3 h-3" />Note
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── PRICING ── */}
            {section === "pricing" && <PricingPanel itinerary={itinerary} />}

          </div>
        </div>
      </div>

      {/* Modal */}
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