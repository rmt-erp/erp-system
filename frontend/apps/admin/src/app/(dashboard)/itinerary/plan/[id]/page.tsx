"use client";

import React, { useState, useRef, useCallback, useEffect, FC, ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Globe, LayoutList, Receipt,
  CheckCircle, ChevronDown, ChevronRight,
  Users, BarChart2, Edit3, X, Check, Plus, Trash2,
  Hotel, Bus, Plane, UserCheck, FileText, Activity,
  Search, DollarSign, Share2, Calendar,
  MapPin,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi, Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";
import { computePricingBreakdown } from "../../components/PricingUtils";
import { apiClient } from "@/lib/api/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type SectionKey  = "overview" | "itinerary" | "pricing";
type StatusKey   = "draft" | "confirmed" | "cancelled";
type AddItemType = "hotel" | "transport" | "airline" | "guide" | "permit" | "activity";

interface SelectOption {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
  raw?: any;
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants / meta
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_META: Record<StatusKey, { bg: string; text: string; dot: string }> = {
  draft:     { bg: "#F1F5F9", text: "#64748B", dot: "#94A3B8" },
  confirmed: { bg: "#F0FDF4", text: "#16A34A", dot: "#22C55E" },
  cancelled: { bg: "#FFF1F2", text: "#E11D48", dot: "#FB7185" },
};

const TYPE_META: Record<AddItemType, { label: string; icon: FC<any>; bg: string; text: string; accent: string }> = {
  hotel:     { label: "Hotel",     icon: Hotel,     bg: "#EEF2FF", text: "#4F46E5", accent: "#6366F1" },
  transport: { label: "Transport", icon: Bus,       bg: "#FFF7ED", text: "#EA580C", accent: "#F97316" },
  airline:   { label: "Airline",   icon: Plane,     bg: "#F0F9FF", text: "#0891B2", accent: "#06B6D4" },
  guide:     { label: "Guide",     icon: UserCheck, bg: "#F0FDF4", text: "#16A34A", accent: "#22C55E" },
  permit:    { label: "Permit",    icon: FileText,  bg: "#FFF1F2", text: "#E11D48", accent: "#F43F5E" },
  activity:  { label: "Activity",  icon: Activity,  bg: "#F5F3FF", text: "#7C3AED", accent: "#8B5CF6" },
};

const DAY_COLORS = [
  { bg: "#E8F4FD", accent: "#2196F3" },
  { bg: "#FFF3E0", accent: "#FF9800" },
  { bg: "#F3E5F5", accent: "#9C27B0" },
  { bg: "#E8F5E9", accent: "#4CAF50" },
  { bg: "#FCE4EC", accent: "#E91E63" },
  { bg: "#FFF9C4", accent: "#F9A825" },
  { bg: "#E0F2F1", accent: "#009688" },
];

// ─────────────────────────────────────────────────────────────────────────────
// API helpers
// ─────────────────────────────────────────────────────────────────────────────

async function getUSDRate(): Promise<number | null> {
  try {
    const fyRes = await apiClient.get<any[]>("/settings/fiscal-years");
    const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];
    const bestFY =
      fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed) ??
      fiscalYears.find((fy: any) => !fy.isClosed) ??
      fiscalYears.sort((a: any, b: any) =>
        new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime()
      )[0];
    if (!bestFY) return null;
    const currRes = await apiClient.get<any[]>("/settings/currency", {
      params: { fiscalYearId: bestFY.id },
    });
    const currencies = Array.isArray(currRes.data) ? currRes.data : [];
    const usd = currencies.find((c: any) => String(c.code ?? "").toUpperCase() === "USD");
    return usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null;
  } catch { return null; }
}

async function fetchVendorsByCategory(categoryKeyword: string, search = ""): Promise<SelectOption[]> {
  const res = await apiClient.get<any[]>("/vendors", { params: search ? { search } : {} });
  return (res.data ?? [])
    .filter((v: any) => v.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()))
    .slice(0, 30)
    .map((v: any) => ({ id: v.id, label: v.name, badge: v.code, subtitle: v.city ?? undefined, raw: v }));
}

async function fetchServicesByCategory(categoryKeyword: string, search = ""): Promise<SelectOption[]> {
  const res = await apiClient.get<any[]>("/services", { params: search ? { search } : {} });
  return (res.data ?? [])
    .filter((s: any) => s.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()))
    .slice(0, 30)
    .map((s: any) => ({ id: s.id, label: s.name, badge: s.code, raw: s }));
}

async function fetchActivities(search = ""): Promise<SelectOption[]> {
  const res = await apiClient.get<any[]>("/services", { params: search ? { search } : {} });
  return (res.data ?? [])
    .filter((s: any) => s.category?.name?.toLowerCase().includes("activit"))
    .slice(0, 30)
    .map((s: any) => ({ id: s.id, label: s.name, badge: s.code, subtitle: s.partnerGroupName ?? undefined, raw: s }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Formatting helpers
// ─────────────────────────────────────────────────────────────────────────────

const fmtUSD = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtCur = (n: number, cur = "USD") =>
  cur === "USD"
    ? fmtUSD(n)
    : `${cur} ${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// ─────────────────────────────────────────────────────────────────────────────
// Status pill
// ─────────────────────────────────────────────────────────────────────────────

function StatusPill({ status }: { status: StatusKey }) {
  const m = STATUS_META[status];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: m.bg, color: m.text, padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: m.dot, display: "inline-block" }} />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Type picker modal (step 1)
// ─────────────────────────────────────────────────────────────────────────────

function TypePickerModal({ onSelect, onClose }: { onSelect: (t: AddItemType) => void; onClose: () => void }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,23,42,0.45)", backdropFilter: "blur(4px)" }}>
      <div style={{ background: "#fff", borderRadius: 20, width: 420, boxShadow: "0 24px 80px rgba(0,0,0,0.18)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 20px 14px", borderBottom: "1px solid #F1F5F9" }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>Add item to day</span>
          <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: "#94A3B8", display: "flex" }}>
            <X size={18} />
          </button>
        </div>
        <div style={{ padding: "16px 20px 20px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          {(Object.entries(TYPE_META) as [AddItemType, typeof TYPE_META[AddItemType]][]).map(([type, meta]) => {
            const Icon = meta.icon;
            return (
              <button
                key={type}
                onClick={() => onSelect(type)}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "16px 12px", borderRadius: 14, border: "1.5px solid #F1F5F9", background: "#FAFAFA", cursor: "pointer", transition: "all 0.15s" }}
                onMouseEnter={e => { e.currentTarget.style.background = meta.bg; e.currentTarget.style.borderColor = meta.accent; }}
                onMouseLeave={e => { e.currentTarget.style.background = "#FAFAFA"; e.currentTarget.style.borderColor = "#F1F5F9"; }}
              >
                <div style={{ width: 40, height: 40, borderRadius: 12, background: meta.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon size={18} color={meta.accent} />
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Item search modal (step 2)
// ─────────────────────────────────────────────────────────────────────────────

function ItemSearchModal({
  type, onSelect, onBack, onClose,
}: {
  type: AddItemType;
  onSelect: (opt: SelectOption) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const meta = TYPE_META[type];
  const Icon = meta.icon;
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SelectOption[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    try {
      let results: SelectOption[] = [];
      if (type === "hotel")          results = await fetchVendorsByCategory("hotel", q);
      else if (type === "transport") results = await fetchServicesByCategory("transport", q);
      else if (type === "airline")   results = await fetchServicesByCategory("airline", q);
      else if (type === "guide")     results = await fetchServicesByCategory("guide", q);
      else if (type === "permit")    results = await fetchServicesByCategory("permit", q);
      else if (type === "activity")  results = await fetchActivities(q);
      setItems(results);
    } catch { setItems([]); }
    finally { setLoading(false); }
  }, [type]);

  useEffect(() => { load(""); }, [load]);
  useEffect(() => {
    const t = setTimeout(() => load(query), 300);
    return () => clearTimeout(t);
  }, [query, load]);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,23,42,0.45)", backdropFilter: "blur(4px)" }}>
      <div style={{ background: "#fff", borderRadius: 20, width: 480, maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: "0 24px 80px rgba(0,0,0,0.18)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 18px", borderBottom: "1px solid #F1F5F9", background: meta.bg }}>
          <button onClick={onBack} style={{ border: "none", background: "rgba(0,0,0,0.06)", cursor: "pointer", color: meta.text, borderRadius: 8, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <ArrowLeft size={15} />
          </button>
          <Icon size={16} color={meta.accent} />
          <span style={{ fontSize: 14, fontWeight: 700, color: meta.text, flex: 1 }}>Select {meta.label}</span>
          <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: meta.text, display: "flex" }}>
            <X size={18} />
          </button>
        </div>
        <div style={{ padding: "12px 18px", borderBottom: "1px solid #F8FAFC" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#F8FAFC", borderRadius: 10, padding: "8px 12px", border: "1px solid #F1F5F9" }}>
            <Search size={14} color="#94A3B8" />
            <input
              autoFocus value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={`Search ${meta.label.toLowerCase()}s…`}
              style={{ flex: 1, border: "none", background: "none", fontSize: 13, color: "#0F172A", outline: "none" }}
            />
            {loading && <Loader2 size={14} color="#94A3B8" style={{ animation: "spin 1s linear infinite" }} />}
          </div>
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {items.length === 0 && !loading ? (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>No results found</div>
          ) : (
            items.map(opt => (
              <button
                key={opt.id}
                onClick={() => onSelect(opt)}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 18px", border: "none", background: "none", cursor: "pointer", borderBottom: "1px solid #F8FAFC", textAlign: "left", transition: "background 0.1s" }}
                onMouseEnter={e => (e.currentTarget.style.background = "#F8FAFC")}
                onMouseLeave={e => (e.currentTarget.style.background = "none")}
              >
                <div style={{ width: 36, height: 36, borderRadius: 10, background: meta.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon size={16} color={meta.accent} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>{opt.label}</div>
                  {opt.subtitle && <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{opt.subtitle}</div>}
                </div>
                {opt.badge && (
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: meta.bg, color: meta.text }}>{opt.badge}</span>
                )}
                <ChevronRight size={14} color="#CBD5E1" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Editable day title — FIX: isolated from accordion, small pencil trigger only
// ─────────────────────────────────────────────────────────────────────────────

function EditableDayTitle({
  title,
  fallback,
  onSave,
}: {
  title: string | null;
  fallback: string;
  onSave: (v: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title ?? "");

  const commit = () => {
    onSave(draft.trim() || "");
    setEditing(false);
  };

  if (editing) {
    return (
      // stopPropagation so click inside input never toggles the accordion
      <div
        style={{ display: "flex", alignItems: "center", gap: 6 }}
        onClick={e => e.stopPropagation()}
        onMouseDown={e => e.stopPropagation()}
      >
        <input
          autoFocus
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
          style={{
            fontSize: 14, fontWeight: 700, color: "#0F172A",
            border: "1.5px solid #3B82F6", borderRadius: 8,
            padding: "3px 8px", outline: "none", background: "#fff",
            minWidth: 160, maxWidth: 260,
          }}
          placeholder={fallback}
        />
        <button
          onMouseDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); commit(); }}
          style={{ width: 26, height: 26, borderRadius: 7, background: "#3B82F6", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", flexShrink: 0 }}
        >
          <Check size={13} />
        </button>
        <button
          onMouseDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); setEditing(false); }}
          style={{ width: 26, height: 26, borderRadius: 7, background: "#F1F5F9", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748B", flexShrink: 0 }}
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    // Only the pencil icon triggers edit, not the whole title span
    <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {title || fallback}
      </span>
      <button
        // stopPropagation so clicking the pencil never toggles the accordion
        onMouseDown={e => e.stopPropagation()}
        onClick={e => {
          e.stopPropagation();
          setDraft(title ?? "");
          setEditing(true);
        }}
        style={{ background: "none", border: "none", cursor: "pointer", color: "#CBD5E1", padding: "2px 4px", borderRadius: 5, display: "flex", alignItems: "center", flexShrink: 0, lineHeight: 1 }}
        onMouseEnter={e => (e.currentTarget.style.color = "#64748B")}
        onMouseLeave={e => (e.currentTarget.style.color = "#CBD5E1")}
        title="Edit day title"
      >
        <Edit3 size={12} />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Table primitives
// ─────────────────────────────────────────────────────────────────────────────

const TH = ({ children, right }: { children: ReactNode; right?: boolean }) => (
  <th style={{ padding: "7px 10px", fontSize: 10, fontWeight: 700, color: "#64748B", textAlign: right ? "right" : "left", background: "#F8FAFC", borderBottom: "2px solid #E2E8F0", borderRight: "1px solid #F1F5F9", whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: "0.05em" }}>
    {children}
  </th>
);
const TD = ({ children, right, bold, color, colSpan }: { children: ReactNode; right?: boolean; bold?: boolean; color?: string; colSpan?: number }) => (
  <td colSpan={colSpan} style={{ padding: "7px 10px", fontSize: 12, color: color ?? "#334155", textAlign: right ? "right" : "left", borderBottom: "1px solid #F8FAFC", borderRight: "1px solid #F1F5F9", fontWeight: bold ? 700 : 400, fontVariantNumeric: right ? "tabular-nums" : undefined }}>
    {children}
  </td>
);

// ─────────────────────────────────────────────────────────────────────────────
// Price calculation helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Compute the total "room-only" price for a selection, given:
 *  - selectedRoomIdx  → which room type row
 *  - selectedPkgIdx   → which package (or null)
 *  - includedMeals    → set of mandatory meal indices always included
 *  - hasGitFit        → use git/fit column
 *  - groupSize        → for git threshold
 */
function calcRoomTotal(
  sel: any,
  selectedRoomIdx: number | null,
  hasGitFit: boolean,
  groupSize: number,
): number {
  const rooms: any[] = sel.rooms ?? [];
  if (selectedRoomIdx === null || !rooms[selectedRoomIdx]) return 0;
  const room = rooms[selectedRoomIdx];
  if (hasGitFit && groupSize >= 10 && room.gitPrice > 0) return room.gitPrice;
  if (hasGitFit && room.fitPrice > 0) return room.fitPrice;
  return room.nettPayable;
}

function calcPackageTotal(
  sel: any,
  selectedPkgIdx: number | null,
  selectedPkgBasisIdx: number | null,
  hasGitFit: boolean,
  groupSize: number,
): number {
  const pkgs: any[] = sel.packageLines ?? [];
  if (selectedPkgIdx === null || !pkgs[selectedPkgIdx]) return 0;
  const pkg = pkgs[selectedPkgIdx];
  const pricing: any[] = pkg.pricing ?? [];
  if (selectedPkgBasisIdx === null || !pricing[selectedPkgBasisIdx]) {
    // fallback: use first row
    const row = pricing[0];
    if (!row) return 0;
    if (hasGitFit && groupSize >= 10 && row.git > 0) return row.git;
    if (hasGitFit && row.fit > 0) return row.fit;
    return row.nett;
  }
  const row = pricing[selectedPkgBasisIdx];
  if (hasGitFit && groupSize >= 10 && row.git > 0) return row.git;
  if (hasGitFit && row.fit > 0) return row.fit;
  return row.nett;
}

function calcMealsTotal(
  sel: any,
  selectedMealIdxs: Set<number>,
  hasGitFit: boolean,
  groupSize: number,
): number {
  const meals: any[] = sel.mealLines ?? [];
  return meals.reduce((sum, m, i) => {
    // Mandatory meals always included; optional ones only if selected
    if (!m.mandatory && !selectedMealIdxs.has(i)) return sum;
    if (hasGitFit && groupSize >= 10 && m.gitRate > 0) return sum + m.gitRate;
    if (hasGitFit && m.fitRate > 0) return sum + m.fitRate;
    return sum + m.nettRate;
  }, 0);
}

function applyAgentMarkup(price: number, markup: number): number {
  if (markup <= 0) return price;
  return Math.ceil(price * (1 + markup / 100));
}

// ─────────────────────────────────────────────────────────────────────────────
// Hotel expanded card — full pricing + agent pricing table
// ─────────────────────────────────────────────────────────────────────────────

function HotelExpandedCard({
  sel,
  hasGitFit,
  hasAgent,
  groupSize,
  onUpdateSelection,
}: {
  sel: any;
  hasGitFit: boolean;
  hasAgent: boolean;
  groupSize: number;
  onUpdateSelection: (updated: any) => void;
}) {
  const rooms: any[]        = sel.rooms ?? [];
  const mealLines: any[]    = sel.mealLines ?? [];
  const productLines: any[] = sel.productLines ?? [];
  const packageLines: any[] = sel.packageLines ?? [];
  const agentPricing: any[] = sel.agentPricing ?? [];

  const [selectedRoomIdx, setSelectedRoomIdx]           = useState<number | null>(sel._selectedRoomIdx ?? null);
  const [selectedPkgIdx, setSelectedPkgIdx]             = useState<number | null>(sel._selectedPkgIdx ?? null);
  const [selectedPkgBasisIdx, setSelectedPkgBasisIdx]   = useState<number | null>(sel._selectedPkgBasisIdx ?? null);
  const [selectedAgentIdx, setSelectedAgentIdx]         = useState<number | null>(sel._selectedAgentIdx ?? null);
  const [selectedMealIdxs, setSelectedMealIdxs]         = useState<Set<number>>(
    new Set(sel._selectedMealIdxs ?? [])
  );

  // Refs always hold the latest values so the effect can read them without
  // them being stale, and without listing them as effect dependencies.
  const selRef             = useRef(sel);
  const roomIdxRef         = useRef(selectedRoomIdx);
  const pkgIdxRef          = useRef(selectedPkgIdx);
  const pkgBasisIdxRef     = useRef(selectedPkgBasisIdx);
  const agentIdxRef        = useRef(selectedAgentIdx);
  const mealIdxsRef        = useRef(selectedMealIdxs);
  const onUpdateRef        = useRef(onUpdateSelection);

  // Keep refs in sync on every render
  selRef.current           = sel;
  roomIdxRef.current       = selectedRoomIdx;
  pkgIdxRef.current        = selectedPkgIdx;
  pkgBasisIdxRef.current   = selectedPkgBasisIdx;
  agentIdxRef.current      = selectedAgentIdx;
  mealIdxsRef.current      = selectedMealIdxs;
  onUpdateRef.current      = onUpdateSelection;

  // A single flag that says "something changed, please flush to parent"
  const [flushCount, setFlushCount] = useState(0);
  const scheduleFlush = useCallback(() => setFlushCount(c => c + 1), []);

  // The effect runs AFTER the render that changed local state,
  // so it is never called during a render — React is happy.
  useEffect(() => {
    if (flushCount === 0) return;
    onUpdateRef.current({
      ...selRef.current,
      _selectedRoomIdx:     roomIdxRef.current,
      _selectedPkgIdx:      pkgIdxRef.current,
      _selectedPkgBasisIdx: pkgBasisIdxRef.current,
      _selectedAgentIdx:    agentIdxRef.current,
      _selectedMealIdxs:    [...mealIdxsRef.current],
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flushCount]);

  const toggleMeal = (i: number) => {
    setSelectedMealIdxs(prev => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
    scheduleFlush();
  };

  const selectedRoom  = selectedRoomIdx !== null ? rooms[selectedRoomIdx] : null;
  const selectedAgent = selectedAgentIdx !== null ? agentPricing[selectedAgentIdx] : null;
  const agentMarkup   = selectedAgent ? Number(selectedAgent.markup ?? 0) : 0;

  const roomPrice = calcRoomTotal(sel, selectedRoomIdx, hasGitFit, groupSize);
  const pkgPrice  = calcPackageTotal(sel, selectedPkgIdx, selectedPkgBasisIdx, hasGitFit, groupSize);
  const mealPrice = calcMealsTotal(sel, selectedMealIdxs, hasGitFit, groupSize);
  const subtotal  = roomPrice + pkgPrice + mealPrice;
  const agentTotal = hasAgent && selectedAgent ? applyAgentMarkup(subtotal, agentMarkup) : null;

  const roomPriceOf = (room: any) => {
    if (hasGitFit && groupSize >= 10 && room.gitPrice > 0) return room.gitPrice;
    if (hasGitFit && room.fitPrice > 0) return room.fitPrice;
    return room.nettPayable;
  };

  const mealPriceOf = (m: any) => {
    if (hasGitFit && groupSize >= 10 && m.gitRate > 0) return m.gitRate;
    if (hasGitFit && m.fitRate > 0) return m.fitRate;
    return m.nettRate;
  };

  const pkgRowPriceOf = (row: any) => {
    if (hasGitFit && groupSize >= 10 && row.git > 0) return row.git;
    if (hasGitFit && row.fit > 0) return row.fit;
    return row.nett;
  };

  const sectionTitle = (label: string) => (
    <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", padding: "10px 0 5px" }}>{label}</div>
  );

  const tableWrap: React.CSSProperties  = { border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" };
  const tableStyle: React.CSSProperties = { width: "100%", borderCollapse: "collapse" };

  return (
    <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>

      {/* ── Room Types ── */}
      {rooms.length > 0 && (
        <div>
          {sectionTitle("Room Types & Rates (USD)")}
          <div style={tableWrap}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <TH>Select</TH>
                  <TH>Room Type</TH>
                  <TH right>Nett</TH>
                  {hasGitFit && <TH right>FIT</TH>}
                  {hasGitFit && <TH right>GIT</TH>}
                  <TH right>Capacity</TH>
                </tr>
              </thead>
              <tbody>
                {rooms.map((room: any, ri: number) => {
                  const isSel = selectedRoomIdx === ri;
                  return (
                    <tr
                      key={ri}
                      onClick={() => {
                        const next = isSel ? null : ri;
                        setSelectedRoomIdx(next);
                        scheduleFlush();
                      }}
                      style={{ cursor: "pointer", background: isSel ? "#EEF2FF" : ri % 2 ? "#FAFAFA" : "#fff" }}
                    >
                      <TD>
                        <div style={{ width: 16, height: 16, borderRadius: 4, border: isSel ? "none" : "2px solid #CBD5E1", background: isSel ? "#6366F1" : "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {isSel && <Check size={10} color="#fff" />}
                        </div>
                      </TD>
                      <TD bold={isSel} color={isSel ? "#4F46E5" : undefined}>{room.roomTypeName}</TD>
                      <TD right color="#64748B">{fmtUSD(room.nettPayable)}</TD>
                      {hasGitFit && <TD right color="#D97706">{fmtUSD(room.fitPrice)}</TD>}
                      {hasGitFit && <TD right color="#16A34A">{fmtUSD(room.gitPrice)}</TD>}
                      <TD right>{room.capacity} pax</TD>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Meals & Extras ── */}
      {mealLines.length > 0 && (
        <div>
          {sectionTitle("Meals & Extras (USD)")}
          <div style={tableWrap}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <TH>Incl.</TH>
                  <TH>Service</TH>
                  <TH>Unit</TH>
                  <TH right>Rate</TH>
                  {hasGitFit && <TH right>FIT</TH>}
                  {hasGitFit && <TH right>GIT</TH>}
                  <TH>Status</TH>
                </tr>
              </thead>
              <tbody>
                {mealLines.map((m: any, mi: number) => {
                  const included = m.mandatory || selectedMealIdxs.has(mi);
                  return (
                    <tr
                      key={mi}
                      onClick={() => { if (!m.mandatory) toggleMeal(mi); }}
                      style={{ cursor: m.mandatory ? "default" : "pointer", background: included ? "#F0FDF4" : mi % 2 ? "#FAFAFA" : "#fff" }}
                    >
                      <TD>
                        <div style={{ width: 16, height: 16, borderRadius: 4, border: included ? "none" : "2px solid #CBD5E1", background: included ? (m.mandatory ? "#16A34A" : "#6366F1") : "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {included && <Check size={10} color="#fff" />}
                        </div>
                      </TD>
                      <TD bold>{m.name}</TD>
                      <TD color="#94A3B8">{m.unit || "—"}</TD>
                      <TD right color="#64748B">{fmtUSD(m.nettRate)}</TD>
                      {hasGitFit && <TD right color="#D97706">{fmtUSD(m.fitRate)}</TD>}
                      {hasGitFit && <TD right color="#16A34A">{fmtUSD(m.gitRate)}</TD>}
                      <TD>
                        {m.mandatory
                          ? <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: "#DCFCE7", color: "#16A34A" }}>MANDATORY</span>
                          : <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: 4, background: included ? "#EEF2FF" : "#F1F5F9", color: included ? "#4F46E5" : "#94A3B8" }}>{included ? "ADDED" : "OPTIONAL"}</span>
                        }
                      </TD>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Additional Products ── */}
      {productLines.length > 0 && (
        <div>
          {sectionTitle("Additional Products (USD)")}
          <div style={tableWrap}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <TH>Product</TH>
                  <TH>Unit</TH>
                  <TH right>Nett</TH>
                  {hasGitFit && <TH right>FIT</TH>}
                  {hasGitFit && <TH right>GIT</TH>}
                </tr>
              </thead>
              <tbody>
                {productLines.map((p: any, pi: number) => (
                  <tr key={pi} style={{ background: pi % 2 ? "#FAFAFA" : "#fff" }}>
                    <TD bold>{p.name}</TD>
                    <TD color="#94A3B8">{p.unit || "—"}</TD>
                    <TD right color="#64748B">{fmtUSD(p.nettRate)}</TD>
                    {hasGitFit && <TD right color="#D97706">{fmtUSD(p.fitRate)}</TD>}
                    {hasGitFit && <TD right color="#16A34A">{fmtUSD(p.gitRate)}</TD>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Packages (selectable) ── */}
      {packageLines.length > 0 && (
        <div>
          {sectionTitle("Packages — Select One (optional)")}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {packageLines.map((pkg: any, pkgi: number) => {
              const isPkgSel = selectedPkgIdx === pkgi;
              return (
                <div
                  key={pkgi}
                  style={{ border: isPkgSel ? "1.5px solid #6366F1" : "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden", background: isPkgSel ? "#F5F3FF" : "#fff", transition: "all 0.15s", cursor: "pointer" }}
                  onClick={() => {
                    if (isPkgSel) {
                      setSelectedPkgIdx(null);
                      setSelectedPkgBasisIdx(null);
                    } else {
                      setSelectedPkgIdx(pkgi);
                      setSelectedPkgBasisIdx(null);
                    }
                    scheduleFlush();
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderBottom: "1px solid #F1F5F9" }}>
                    <div style={{ width: 16, height: 16, borderRadius: 4, border: isPkgSel ? "none" : "2px solid #CBD5E1", background: isPkgSel ? "#6366F1" : "none", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {isPkgSel && <Check size={10} color="#fff" />}
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: isPkgSel ? "#4F46E5" : "#334155", flex: 1 }}>{pkg.name}</span>
                    {pkg.duration && <span style={{ fontSize: 10, color: "#94A3B8", fontWeight: 600 }}>{pkg.duration}</span>}
                  </div>

                  {pkg.pricing?.length > 0 && (
                    <table style={tableStyle}>
                      <thead>
                        <tr>
                          <TH>Select basis</TH>
                          <TH>Basis</TH>
                          <TH right>Nett</TH>
                          {hasGitFit && <TH right>FIT</TH>}
                          {hasGitFit && <TH right>GIT</TH>}
                          <TH right>Effective</TH>
                        </tr>
                      </thead>
                      <tbody>
                        {pkg.pricing.map((row: any, ri: number) => {
                          const isBasisSel = isPkgSel && selectedPkgBasisIdx === ri;
                          const effective  = pkgRowPriceOf(row);
                          return (
                            <tr
                              key={ri}
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedPkgIdx(pkgi);
                                setSelectedPkgBasisIdx(isBasisSel ? null : ri);
                                scheduleFlush();
                              }}
                              style={{ cursor: "pointer", background: isBasisSel ? "#EEF2FF" : ri % 2 ? "#FAFAFA" : "#fff" }}
                            >
                              <TD>
                                <div style={{ width: 14, height: 14, borderRadius: 3, border: isBasisSel ? "none" : "2px solid #CBD5E1", background: isBasisSel ? "#6366F1" : "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                  {isBasisSel && <Check size={9} color="#fff" />}
                                </div>
                              </TD>
                              <TD bold={isBasisSel} color={isBasisSel ? "#4F46E5" : undefined}>{row.label}</TD>
                              <TD right color="#64748B">{fmtUSD(row.nett)}</TD>
                              {hasGitFit && <TD right color="#D97706">{fmtUSD(row.fit)}</TD>}
                              {hasGitFit && <TD right color="#16A34A">{fmtUSD(row.git)}</TD>}
                              <TD right bold color="#4F46E5">{fmtUSD(effective)}</TD>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Agent Pricing Table ── */}
      {hasAgent && agentPricing.length > 0 && (
        <div>
          {sectionTitle("Agent Pricing — Select Agent")}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {agentPricing.map((ap: any, ai: number) => {
              const isAgentSel = selectedAgentIdx === ai;
              const markup     = Number(ap.markup ?? 0);

              const agentRoomRows = rooms.map((room: any) => ({
                name:    room.roomTypeName,
                nett:    roomPriceOf(room),
                selling: applyAgentMarkup(roomPriceOf(room), markup),
              }));

              const agentMealRows = mealLines
                .map((m: any, mi: number) =>
                  (m.mandatory || selectedMealIdxs.has(mi))
                    ? { name: m.name, nett: mealPriceOf(m), selling: applyAgentMarkup(mealPriceOf(m), markup) }
                    : null
                )
                .filter(Boolean) as { name: string; nett: number; selling: number }[];

              const pkgRow = (selectedPkgIdx !== null && packageLines[selectedPkgIdx])
                ? (() => {
                    const pkg         = packageLines[selectedPkgIdx];
                    const pricingRows: any[] = pkg.pricing ?? [];
                    const row         = selectedPkgBasisIdx !== null ? pricingRows[selectedPkgBasisIdx] : pricingRows[0];
                    if (!row) return null;
                    const nett = pkgRowPriceOf(row);
                    return { name: pkg.name, basis: row.label, nett, selling: applyAgentMarkup(nett, markup) };
                  })()
                : null;

              return (
                <div
                  key={ai}
                  onClick={() => {
                    setSelectedAgentIdx(isAgentSel ? null : ai);
                    scheduleFlush();
                  }}
                  style={{ border: isAgentSel ? "1.5px solid #7C3AED" : "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden", cursor: "pointer", background: isAgentSel ? "#F5F3FF" : "#fff", transition: "all 0.15s" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderBottom: "1px solid #F1F5F9" }}>
                    <div style={{ width: 16, height: 16, borderRadius: 4, border: isAgentSel ? "none" : "2px solid #CBD5E1", background: isAgentSel ? "#7C3AED" : "none", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {isAgentSel && <Check size={10} color="#fff" />}
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: isAgentSel ? "#7C3AED" : "#334155", flex: 1 }}>{ap.agent}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: isAgentSel ? "#DDD6FE" : "#F1F5F9", color: isAgentSel ? "#7C3AED" : "#64748B" }}>
                      {markup > 0 ? `+${markup}%` : "Base Rate"}
                    </span>
                  </div>

                  {isAgentSel && (
                    <div>
                      {agentRoomRows.length > 0 && (
                        <>
                          <div style={{ padding: "6px 12px 2px", background: "#FAFAFA", borderBottom: "1px solid #F1F5F9" }}>
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Room rates</span>
                          </div>
                          <table style={tableStyle}>
                            <thead>
                              <tr>
                                <TH>Room Type</TH>
                                <TH right>Base Rate</TH>
                                <TH right>Agent Selling</TH>
                                <TH right>Margin</TH>
                              </tr>
                            </thead>
                            <tbody>
                              {agentRoomRows.map((r, ri) => (
                                <tr key={ri} style={{ background: selectedRoomIdx === ri ? "#F5F3FF" : ri % 2 ? "#FAFAFA" : "#fff" }}>
                                  <TD bold={selectedRoomIdx === ri} color={selectedRoomIdx === ri ? "#7C3AED" : undefined}>{r.name}</TD>
                                  <TD right color="#64748B">{fmtUSD(r.nett)}</TD>
                                  <TD right bold color="#7C3AED">{fmtUSD(r.selling)}</TD>
                                  <TD right color="#16A34A">{markup > 0 ? `+${fmtUSD(r.selling - r.nett)}` : "—"}</TD>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </>
                      )}

                      {agentMealRows.length > 0 && (
                        <>
                          <div style={{ padding: "6px 12px 2px", background: "#FAFAFA", borderBottom: "1px solid #F1F5F9", borderTop: "1px solid #F1F5F9" }}>
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Meals & extras (included)</span>
                          </div>
                          <table style={tableStyle}>
                            <thead>
                              <tr>
                                <TH>Service</TH>
                                <TH right>Base Rate</TH>
                                <TH right>Agent Selling</TH>
                                <TH right>Margin</TH>
                              </tr>
                            </thead>
                            <tbody>
                              {agentMealRows.map((m, mi) => (
                                <tr key={mi} style={{ background: mi % 2 ? "#FAFAFA" : "#fff" }}>
                                  <TD bold>{m.name}</TD>
                                  <TD right color="#64748B">{fmtUSD(m.nett)}</TD>
                                  <TD right bold color="#7C3AED">{fmtUSD(m.selling)}</TD>
                                  <TD right color="#16A34A">{markup > 0 ? `+${fmtUSD(m.selling - m.nett)}` : "—"}</TD>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </>
                      )}

                      {pkgRow && (
                        <>
                          <div style={{ padding: "6px 12px 2px", background: "#FAFAFA", borderBottom: "1px solid #F1F5F9", borderTop: "1px solid #F1F5F9" }}>
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Package</span>
                          </div>
                          <table style={tableStyle}>
                            <thead>
                              <tr>
                                <TH>Package</TH>
                                <TH>Basis</TH>
                                <TH right>Base Rate</TH>
                                <TH right>Agent Selling</TH>
                              </tr>
                            </thead>
                            <tbody>
                              <tr style={{ background: "#F5F3FF" }}>
                                <TD bold color="#4F46E5">{pkgRow.name}</TD>
                                <TD color="#94A3B8">{pkgRow.basis}</TD>
                                <TD right color="#64748B">{fmtUSD(pkgRow.nett)}</TD>
                                <TD right bold color="#7C3AED">{fmtUSD(pkgRow.selling)}</TD>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      )}

                      {selectedRoomIdx !== null && (
                        <div style={{ padding: "10px 12px", background: "#F5F3FF", borderTop: "1px solid #DDD6FE", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#7C3AED" }}>Agent Grand Total</div>
                            <div style={{ fontSize: 10, color: "#A78BFA" }}>
                              Room{pkgRow ? " + Package" : ""}{agentMealRows.length > 0 ? " + Meals" : ""}
                            </div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div style={{ fontSize: 16, fontWeight: 800, color: "#7C3AED" }}>
                              {fmtUSD(applyAgentMarkup(subtotal, markup))}
                            </div>
                            <div style={{ fontSize: 10, color: "#94A3B8" }}>vs {fmtUSD(subtotal)} base</div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Running Total Summary ── */}
      {selectedRoomIdx !== null && (
        <div style={{ background: "#fff", border: "1.5px solid #E2E8F0", borderRadius: 10, padding: "12px 14px", marginTop: 4 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Price Summary</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, color: "#64748B" }}>Room ({selectedRoom?.roomTypeName})</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>{fmtUSD(roomPrice)}</span>
            </div>
            {pkgPrice > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 12, color: "#64748B" }}>Package ({packageLines[selectedPkgIdx!]?.name})</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#4F46E5" }}>{fmtUSD(pkgPrice)}</span>
              </div>
            )}
            {mealPrice > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 12, color: "#64748B" }}>Meals & extras</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>{fmtUSD(mealPrice)}</span>
              </div>
            )}
            <div style={{ borderTop: "1px solid #F1F5F9", paddingTop: 6, marginTop: 3, display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>Subtotal</span>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#0F172A" }}>{fmtUSD(subtotal)}</span>
            </div>
            {agentTotal !== null && (
              <div style={{ display: "flex", justifyContent: "space-between", background: "#F5F3FF", borderRadius: 7, padding: "5px 8px", marginTop: 2 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#7C3AED" }}>Agent selling ({selectedAgent?.agent})</span>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#7C3AED" }}>{fmtUSD(agentTotal)}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Transport expanded card
// ─────────────────────────────────────────────────────────────────────────────

function TransportExpandedCard({
  sel,
  onUpdateSelection,
}: {
  sel: any;
  onUpdateSelection: (updated: any) => void;
}) {
  const allRates: any[] = sel.allVehicleRates ?? [];

  if (allRates.length === 0) {
    return (
      <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8, fontSize: 12, color: "#94A3B8" }}>
        No vehicle rate details available. Total: {fmtUSD(sel.totalPrice ?? 0)}
      </div>
    );
  }

  return (
    <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Vehicle Types & Pricing (USD) — Select One</div>
      <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <TH>Select</TH>
              <TH>Vehicle Type</TH>
              <TH>Pricing Type</TH>
              <TH right>Total (USD)</TH>
            </tr>
          </thead>
          <tbody>
            {allRates.map((rate: any, ri: number) => {
              const isSel = sel.vehicleTypeId === rate.vehicleTypeId;
              return (
                <tr
                  key={ri}
                  onClick={() => onUpdateSelection({
                    ...sel,
                    vehicleTypeId: rate.vehicleTypeId,
                    vehicleTypeName: rate.vehicleTypeName,
                    totalPrice: rate.totalUsd ?? 0,
                    isReserved: rate.pricingType === "reserved",
                  })}
                  style={{ cursor: "pointer", background: isSel ? "#FFF7ED" : ri % 2 ? "#FAFAFA" : "#fff" }}
                >
                  <TD>
                    <div style={{ width: 16, height: 16, borderRadius: 4, border: isSel ? "none" : "2px solid #CBD5E1", background: isSel ? "#F97316" : "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {isSel && <Check size={10} color="#fff" />}
                    </div>
                  </TD>
                  <TD bold={isSel} color={isSel ? "#EA580C" : undefined}>{rate.vehicleTypeName ?? "Vehicle"}</TD>
                  <TD>
                    {rate.pricingType && (
                      <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: "#FFF7ED", color: "#EA580C" }}>{rate.pricingType}</span>
                    )}
                  </TD>
                  <TD right bold={isSel} color={isSel ? "#EA580C" : undefined}>{fmtUSD(rate.totalUsd ?? 0)}</TD>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sel.vehicleTypeId && (
        <div style={{ marginTop: 6, padding: "8px 12px", background: "#FFF7ED", borderRadius: 8, fontSize: 12, color: "#EA580C", fontWeight: 600 }}>
          ✓ {sel.vehicleTypeName} — {fmtUSD(sel.totalPrice ?? 0)} {sel.isReserved ? "(Reserved)" : ""}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Airline, Guide, Permit, Activity expanded cards (unchanged)
// ─────────────────────────────────────────────────────────────────────────────

function AirlineExpandedCard({ sel, hasAgent }: { sel: any; hasAgent: boolean }) {
  return (
    <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Flight Details</div>
      <div style={{ display: "grid", gridTemplateColumns: hasAgent ? "1fr 1fr 1fr" : "1fr 1fr", gap: 10 }}>
        <div style={{ background: "#fff", borderRadius: 8, padding: "10px 12px", border: "1px solid #E2E8F0" }}>
          <div style={{ fontSize: 10, color: "#94A3B8", fontWeight: 600, marginBottom: 3 }}>SECTOR</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{sel.sectorName ?? "—"}</div>
        </div>
        <div style={{ background: "#F0F9FF", borderRadius: 8, padding: "10px 12px", border: "1px solid #BAE6FD" }}>
          <div style={{ fontSize: 10, color: "#0891B2", fontWeight: 600, marginBottom: 3 }}>SELLING PRICE</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#0891B2" }}>{fmtCur(sel.sellingPrice, sel.currency)}</div>
        </div>
        {hasAgent && (
          <div style={{ background: "#F5F3FF", borderRadius: 8, padding: "10px 12px", border: "1px solid #DDD6FE" }}>
            <div style={{ fontSize: 10, color: "#7C3AED", fontWeight: 600, marginBottom: 3 }}>AGENT PRICE</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#7C3AED" }}>{sel.agentPrice != null ? fmtCur(sel.agentPrice, sel.currency) : "—"}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function GuideExpandedCard({ sel, groupSize }: { sel: any; groupSize: number }) {
  return (
    <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Guide Details</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        <div style={{ background: "#fff", borderRadius: 8, padding: "10px 12px", border: "1px solid #E2E8F0" }}>
          <div style={{ fontSize: 10, color: "#94A3B8", fontWeight: 600, marginBottom: 3 }}>ROLE</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{sel.roleName ?? "—"}</div>
        </div>
        <div style={{ background: "#F0FDF4", borderRadius: 8, padding: "10px 12px", border: "1px solid #BBF7D0" }}>
          <div style={{ fontSize: 10, color: "#16A34A", fontWeight: 600, marginBottom: 3 }}>PER DAY</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#16A34A" }}>{fmtUSD(sel.paymentPerDay)}</div>
        </div>
        <div style={{ background: "#F0FDF4", borderRadius: 8, padding: "10px 12px", border: "1px solid #BBF7D0" }}>
          <div style={{ fontSize: 10, color: "#16A34A", fontWeight: 600, marginBottom: 3 }}>TOTAL</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#16A34A" }}>{fmtUSD(sel.totalPrice)}</div>
        </div>
        <div style={{ background: "#fff", borderRadius: 8, padding: "10px 12px", border: "1px solid #E2E8F0", gridColumn: "1/-1" }}>
          <div style={{ fontSize: 10, color: "#94A3B8", fontWeight: 600, marginBottom: 3 }}>PER PERSON (÷{groupSize})</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{fmtUSD(sel.totalPrice / Math.max(groupSize, 1))}</div>
        </div>
      </div>
    </div>
  );
}

function PermitExpandedCard({ sel }: { sel: any }) {
  return (
    <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Permit Details</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        <div style={{ background: "#fff", borderRadius: 8, padding: "10px 12px", border: "1px solid #E2E8F0" }}>
          <div style={{ fontSize: 10, color: "#94A3B8", fontWeight: 600, marginBottom: 3 }}>PERMIT NAME</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{sel.permitName ?? "—"}</div>
        </div>
        <div style={{ background: "#FFF1F2", borderRadius: 8, padding: "10px 12px", border: "1px solid #FECDD3" }}>
          <div style={{ fontSize: 10, color: "#E11D48", fontWeight: 600, marginBottom: 3 }}>TOTAL (NPR)</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#E11D48" }}>{fmtCur(sel.totalNpr, "NPR")}</div>
        </div>
        <div style={{ background: "#FFF1F2", borderRadius: 8, padding: "10px 12px", border: "1px solid #FECDD3" }}>
          <div style={{ fontSize: 10, color: "#E11D48", fontWeight: 600, marginBottom: 3 }}>TOTAL (USD)</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#E11D48" }}>{fmtUSD(sel.totalUsd)}</div>
        </div>
      </div>
    </div>
  );
}

function ActivityExpandedCard({ sel, hasAgent }: { sel: any; hasAgent: boolean }) {
  return (
    <div style={{ background: "#F8FAFC", borderRadius: 12, padding: "12px 14px", marginTop: 8 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Activity Pricing</div>
      <div style={{ display: "grid", gridTemplateColumns: hasAgent ? "1fr 1fr" : "1fr", gap: 10 }}>
        <div style={{ background: "#F5F3FF", borderRadius: 8, padding: "10px 12px", border: "1px solid #DDD6FE" }}>
          <div style={{ fontSize: 10, color: "#7C3AED", fontWeight: 600, marginBottom: 3 }}>SELLING PRICE</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#7C3AED" }}>{sel.sellingPrice != null ? fmtCur(sel.sellingPrice, sel.currency) : "Not set"}</div>
        </div>
        {hasAgent && (
          <div style={{ background: "#F5F3FF", borderRadius: 8, padding: "10px 12px", border: "1px solid #DDD6FE" }}>
            <div style={{ fontSize: 10, color: "#7C3AED", fontWeight: 600, marginBottom: 3 }}>AGENT PRICE</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#7C3AED" }}>{sel.agentPrice != null ? fmtCur(sel.agentPrice, sel.currency) : "—"}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Expandable item row
// ─────────────────────────────────────────────────────────────────────────────

function ExpandableDayItemRow({
  itemType, name, note, price, onDelete, children,
}: {
  itemType: AddItemType;
  name: string;
  note: string;
  price: string;
  onDelete: () => void;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = TYPE_META[itemType];
  const Icon = meta.icon;

  return (
    <div
      style={{ border: "1px solid #F1F5F9", borderRadius: 12, background: "#fff", overflow: "hidden" }}
      onMouseEnter={e => (e.currentTarget.style.boxShadow = "0 2px 12px rgba(0,0,0,0.06)")}
      onMouseLeave={e => (e.currentTarget.style.boxShadow = "none")}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", cursor: "pointer" }}
        onClick={() => setExpanded(v => !v)}
      >
        <div style={{ width: 36, height: 36, borderRadius: 10, background: meta.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon size={16} color={meta.accent} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: "#0F172A", marginBottom: 2 }}>{name}</div>
          <div style={{ fontSize: 11, color: "#94A3B8" }}>{note}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>{price}</span>
          <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, background: meta.bg, padding: "2px 7px", borderRadius: 6 }}>{meta.label}</span>
          <button
            onClick={e => { e.stopPropagation(); onDelete(); }}
            style={{ background: "none", border: "none", cursor: "pointer", color: "#CBD5E1", padding: 4, borderRadius: 6, display: "flex" }}
            onMouseEnter={e => (e.currentTarget.style.color = "#EF4444")}
            onMouseLeave={e => (e.currentTarget.style.color = "#CBD5E1")}
          >
            <Trash2 size={13} />
          </button>
          <div style={{ color: "#CBD5E1", display: "flex", transition: "transform 0.2s", transform: expanded ? "rotate(180deg)" : "none" }}>
            <ChevronDown size={15} />
          </div>
        </div>
      </div>
      {expanded && (
        <div style={{ padding: "0 14px 14px", borderTop: "1px solid #F8FAFC" }}>
          {children}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Day accordion
// ─────────────────────────────────────────────────────────────────────────────

interface LocalDayItem {
  id: string;
  type: AddItemType;
  name: string;
  note: string;
  price: string;
  selectionData: any;
}

function DayAccordionNew({
  day, itinerary, isOpen, isActive, onToggle, onActivate, onUpdateDay, usdRate,
}: {
  day: ItineraryDay;
  itinerary: Itinerary;
  isOpen: boolean;
  isActive: boolean;
  onToggle: () => void;
  onActivate: () => void;
  onUpdateDay: (d: ItineraryDay) => void;
  usdRate: number | null;
}) {
  const { bg, accent } = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
  const [localItems, setLocalItems] = useState<LocalDayItem[]>([]);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [addingType, setAddingType] = useState<AddItemType | null>(null);

  useEffect(() => {
    const items: LocalDayItem[] = [];

    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;

      const selRoomIdx: number | null = (h as any)._selectedRoomIdx ?? null;
      const selPkgIdx: number | null  = (h as any)._selectedPkgIdx ?? null;
      const selPkgBasisIdx: number | null = (h as any)._selectedPkgBasisIdx ?? null;
      const selMealIdxs: number[]     = (h as any)._selectedMealIdxs ?? [];
      const hasGitFit = itinerary.hasGitFitPricing;
      const groupSize = itinerary.groupSize;

      const roomsArr: any[] = h.rooms ?? [];
      const selectedRoom = selRoomIdx !== null ? roomsArr[selRoomIdx] : roomsArr[0];

      // Room price
      let roomPrice = 0;
      if (selectedRoom) {
        if (hasGitFit && groupSize >= 10 && selectedRoom.gitPrice > 0) roomPrice = selectedRoom.gitPrice;
        else if (hasGitFit && selectedRoom.fitPrice > 0) roomPrice = selectedRoom.fitPrice;
        else roomPrice = selectedRoom.nettPayable;
      }

      // Meal price (mandatory always + selected optionals)
      const mealLines: any[] = (h as any).mealLines ?? [];
      const mealPrice = mealLines.reduce((sum: number, m: any, mi: number) => {
        if (!m.mandatory && !selMealIdxs.includes(mi)) return sum;
        if (hasGitFit && groupSize >= 10 && m.gitRate > 0) return sum + m.gitRate;
        if (hasGitFit && m.fitRate > 0) return sum + m.fitRate;
        return sum + m.nettRate;
      }, 0);

      // Package price
      const pkgLines: any[] = (h as any).packageLines ?? [];
      let pkgPrice = 0;
      if (selPkgIdx !== null && pkgLines[selPkgIdx]) {
        const pkg = pkgLines[selPkgIdx];
        const pricingRows: any[] = pkg.pricing ?? [];
        const row = selPkgBasisIdx !== null ? pricingRows[selPkgBasisIdx] : null;
        if (row) {
          if (hasGitFit && groupSize >= 10 && row.git > 0) pkgPrice = row.git;
          else if (hasGitFit && row.fit > 0) pkgPrice = row.fit;
          else pkgPrice = row.nett;
        }
      }

      const totalPrice = roomPrice + mealPrice + pkgPrice;
      const displayRoom = selectedRoom ?? roomsArr[0];
      const note = displayRoom
        ? `${displayRoom.roomTypeName}${pkgPrice > 0 ? ` + ${pkgLines[selPkgIdx!]?.name}` : ""}${mealPrice > 0 ? ` + meals` : ""}`
        : "Hotel";

      items.push({
        id: `h-${h.vendorId}`,
        type: "hotel",
        name: h.vendorName,
        note,
        price: displayRoom ? fmtUSD(totalPrice) : "—",
        selectionData: h,
      });
    }

    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId) continue;
      items.push({ id: `t-${t.vendorId}`, type: "transport", name: t.vendorName, note: t.vehicleTypeName ?? "Vehicle", price: fmtUSD(t.totalPrice), selectionData: t });
    }
    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId) continue;
      items.push({ id: `a-${a.vendorId}`, type: "airline", name: a.vendorName, note: a.sectorName ?? "Flight", price: fmtUSD(a.sellingPrice), selectionData: a });
    }
    for (const g of day.guideSelections ?? []) {
      if (!g.serviceId) continue;
      items.push({ id: `g-${g.serviceId}`, type: "guide", name: g.serviceName, note: g.roleName ?? "Guide", price: fmtUSD(g.totalPrice), selectionData: g });
    }
    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId) continue;
      items.push({ id: `p-${p.serviceId}`, type: "permit", name: p.serviceName, note: p.permitName ?? "Permit", price: fmtUSD(p.totalUsd), selectionData: p });
    }
    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId) continue;
      items.push({ id: `ac-${ac.activityId}`, type: "activity", name: ac.activityName, note: "Activity", price: ac.sellingPrice != null ? fmtUSD(ac.sellingPrice) : "—", selectionData: ac });
    }

    setLocalItems(items);
  }, [day, itinerary.hasGitFitPricing, itinerary.groupSize]);

  const handleDeleteItem = (itemId: string) => {
    const item = localItems.find(i => i.id === itemId);
    if (!item) return;
    let updated = { ...day };
    if (item.type === "hotel")     updated.hotelSelections     = (day.hotelSelections ?? []).filter(h => h.vendorId !== item.selectionData.vendorId);
    if (item.type === "transport") updated.transportSelections = (day.transportSelections ?? []).filter(t => t.vendorId !== item.selectionData.vendorId);
    if (item.type === "airline")   updated.airlineSelections   = (day.airlineSelections ?? []).filter(a => a.vendorId !== item.selectionData.vendorId);
    if (item.type === "guide")     updated.guideSelections     = (day.guideSelections ?? []).filter(g => g.serviceId !== item.selectionData.serviceId);
    if (item.type === "permit")    updated.permitSelections    = (day.permitSelections ?? []).filter(p => p.serviceId !== item.selectionData.serviceId);
    if (item.type === "activity")  updated.activitySelections  = (day.activitySelections ?? []).filter(a => a.activityId !== item.selectionData.activityId);
    onUpdateDay(updated);
  };

  const handleUpdateTransportSelection = (vendorId: string, updated: any) => {
    onUpdateDay({
      ...day,
      transportSelections: (day.transportSelections ?? []).map(t =>
        t.vendorId === vendorId ? { ...t, ...updated } : t
      ),
    });
  };

  const handleUpdateHotelSelection = (vendorId: string, updated: any) => {
    onUpdateDay({
      ...day,
      hotelSelections: (day.hotelSelections ?? []).map(h =>
        h.vendorId === vendorId ? { ...h, ...updated } : h
      ),
    });
  };

  const handleItemSelected = async (opt: SelectOption) => {
    setAddingType(null);
    const toUSD = (nprVal: number) => usdRate && usdRate > 0 ? Math.ceil(nprVal / usdRate) : nprVal;
    const nprVal = (rec: Record<string, number> | undefined | null) => {
      if (!rec) return 0;
      return rec["NPR"] ?? rec["npr"] ?? rec["USD"] ?? Object.values(rec)[0] ?? 0;
    };
    let updated = { ...day };

    if (addingType === "hotel") {
      try {
        const vRes = await apiClient.get<any>(`/vendors/${opt.id}`);
        const v = vRes.data;
        const rooms = (v.roomTypeRates ?? []).map((r: any) => ({
          roomTypeName: r.roomTypeName, capacity: 2,
          nettPayable: toUSD(nprVal(r.nettPayable)), fitPrice: toUSD(nprVal(r.fit)), gitPrice: toUSD(nprVal(r.git)), agentPriceOverride: null,
        }));
        const rawMeals = (v.mealExtraServices ?? []) as any[];
        const mealLines = rawMeals.filter((m: any) => !m.routeType && !m.vehicleType && !m.sectorType)
          .map((m: any) => ({ name: m.name ?? "", unit: m.unit ?? null, nettRate: toUSD(Number(m.nettRate ?? 0)), fitRate: toUSD(Number(m.fitRate ?? 0)), gitRate: toUSD(Number(m.gitRate ?? 0)), mandatory: m.mandatory ?? false }));
        const rawExtras = (v.additionalProducts ?? []) as any[];
        const productLines = rawExtras.filter((p: any) => p.unit !== "__package__")
          .map((p: any) => ({ name: p.name ?? "", unit: p.unit ?? null, nettRate: toUSD(Number(p.nettRate ?? 0)), fitRate: toUSD(Number(p.fitRate ?? 0)), gitRate: toUSD(Number(p.gitRate ?? 0)) }));
        const packageLines = rawExtras.filter((p: any) => p.unit === "__package__")
          .map((pkg: any) => ({ name: pkg.name ?? "", duration: pkg.duration ?? null, pricing: (pkg.pricing ?? []).map((row: any) => ({ label: row.label ?? "—", nett: toUSD(Number(row.nett ?? 0)), fit: toUSD(Number(row.fit ?? 0)), git: toUSD(Number(row.git ?? 0)) })) }));
        updated.hotelSelections = [...(day.hotelSelections ?? []), {
          vendorId: opt.id, vendorName: opt.label, rooms, currency: "USD", agentId: null, agentName: null,
          mealLines: mealLines.length > 0 ? mealLines : undefined,
          productLines: productLines.length > 0 ? productLines : undefined,
          packageLines: packageLines.length > 0 ? packageLines : undefined,
          agentPricing: v.agentPricing ?? undefined,
        } as any];
      } catch {
        updated.hotelSelections = [...(day.hotelSelections ?? []), { vendorId: opt.id, vendorName: opt.label, rooms: [], currency: "USD", agentId: null, agentName: null }];
      }
    }

    if (addingType === "transport") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rates = res.data.transportVendorRates ?? [];
        const first = rates[0];
        updated.transportSelections = [...(day.transportSelections ?? []), {
          vendorId: opt.id, vendorName: opt.label,
          vehicleTypeId: first?.vehicleTypeId, vehicleTypeName: first?.vehicleTypeName,
          totalPrice: first?.totalUsd ?? 0, isReserved: first?.pricingType === "reserved",
          currency: "USD", allVehicleRates: rates,
        }];
      } catch {
        updated.transportSelections = [...(day.transportSelections ?? []), { vendorId: opt.id, vendorName: opt.label, totalPrice: 0, isReserved: false, currency: "USD" }];
      }
    }

    if (addingType === "airline") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const sector = res.data.airlineV2?.sectors?.[0];
        updated.airlineSelections = [...(day.airlineSelections ?? []), {
          vendorId: opt.id, vendorName: opt.label,
          sectorId: sector?.inventorySectorId ?? sector?.id,
          sectorName: sector?.sectorName ?? null,
          sellingPrice: sector?.economySellingUSD ?? sector?.economySellingNPR ?? 0,
          agentPrice: sector?.commissionSellingUSD ?? null,
          currency: sector?.currency ?? "NPR",
        }];
      } catch {
        updated.airlineSelections = [...(day.airlineSelections ?? []), { vendorId: opt.id, vendorName: opt.label, sellingPrice: 0, currency: "NPR" }];
      }
    }

    if (addingType === "guide") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rate = res.data.guideStaffRates?.[0];
        updated.guideSelections = [...(day.guideSelections ?? []), {
          serviceId: opt.id, serviceName: opt.label,
          roleId: rate?.roleId ?? null, roleName: rate?.roleName ?? null,
          paymentPerDay: rate?.paymentPerDay ?? 0, totalPrice: rate?.totalUsd ?? 0, currency: "USD",
        }];
      } catch {
        updated.guideSelections = [...(day.guideSelections ?? []), { serviceId: opt.id, serviceName: opt.label, paymentPerDay: 0, totalPrice: 0, currency: "USD" }];
      }
    }

    if (addingType === "permit") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rate = res.data.permitRates?.[0];
        updated.permitSelections = [...(day.permitSelections ?? []), {
          serviceId: opt.id, serviceName: opt.label,
          permitName: rate?.name ?? null, totalNpr: rate?.totalNpr ?? 0, totalUsd: rate?.totalUsd ?? 0,
        }];
      } catch {
        updated.permitSelections = [...(day.permitSelections ?? []), { serviceId: opt.id, serviceName: opt.label, totalNpr: 0, totalUsd: 0 }];
      }
    }

    if (addingType === "activity") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const acts = res.data.serviceActivities ?? [];
        const first = acts[0];
        updated.activitySelections = [...(day.activitySelections ?? []), {
          activityId: opt.id,
          activityName: opt.label,
          sellingPrice: first?.sellingPrice ?? null,
          agentPrice: null,
          currency: "USD",
        }];
      } catch {
        updated.activitySelections = [...(day.activitySelections ?? []), {
          activityId: opt.id,
          activityName: opt.label,
          currency: "USD",
        }];
      }
    }

    onUpdateDay(updated);
  };

  const totalCost = localItems.reduce((s, i) => s + (parseFloat(i.price.replace(/[$,]/g, "")) || 0), 0);

  return (
    <>
      <div style={{ border: isActive ? `1.5px solid ${accent}` : "1.5px solid #F1F5F9", borderRadius: 16, overflow: "hidden", background: "#fff", boxShadow: isActive ? `0 0 0 4px ${accent}18` : "none", transition: "all 0.2s" }}>
        {/* ── Header: clicking the row toggles accordion, pencil-only triggers edit ── */}
        <div
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", cursor: "pointer", background: isOpen ? bg : "#FAFAFA", userSelect: "none" }}
          onClick={() => { onToggle(); onActivate(); }}
        >
          {/* Day number badge */}
          <div style={{ width: 42, height: 42, borderRadius: 12, background: accent, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0, lineHeight: 1, pointerEvents: "none" }}>
            <span style={{ fontSize: 16, fontWeight: 800 }}>{day.dayNumber}</span>
            <span style={{ fontSize: 9, opacity: 0.85 }}>DAY</span>
          </div>

          {/* Title — stopPropagation is handled inside EditableDayTitle via the pencil button only */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <EditableDayTitle
              title={day.title ?? null}
              fallback={`Day ${day.dayNumber}`}
              onSave={v => onUpdateDay({ ...day, title: v || null })}
            />
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2, pointerEvents: "none" }}>
              {localItems.length} item{localItems.length !== 1 ? "s" : ""} · {fmtUSD(totalCost)}
            </div>
          </div>

          {/* Chevron */}
          <div style={{ color: "#94A3B8", transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s", pointerEvents: "none" }}>
            <ChevronDown size={16} />
          </div>
        </div>

        {/* ── Body ── */}
        {isOpen && (
          <div style={{ padding: "12px 16px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
            {localItems.length === 0 && (
              <div style={{ textAlign: "center", padding: "16px 0", color: "#CBD5E1", fontSize: 13 }}>No items yet. Add one below.</div>
            )}

            {localItems.map(item => (
              <ExpandableDayItemRow
                key={item.id}
                itemType={item.type}
                name={item.name}
                note={item.note}
                price={item.price}
                onDelete={() => handleDeleteItem(item.id)}
              >
                {item.type === "hotel" && (
                  <HotelExpandedCard
                    sel={item.selectionData}
                    hasGitFit={itinerary.hasGitFitPricing}
                    hasAgent={itinerary.hasAgentPricing}
                    groupSize={itinerary.groupSize}
                    onUpdateSelection={updated =>
                      handleUpdateHotelSelection(item.selectionData.vendorId, updated)
                    }
                  />
                )}
                {item.type === "transport" && (
                  <TransportExpandedCard
                    sel={item.selectionData}
                    onUpdateSelection={updated => handleUpdateTransportSelection(item.selectionData.vendorId, updated)}
                  />
                )}
                {item.type === "airline" && <AirlineExpandedCard sel={item.selectionData} hasAgent={itinerary.hasAgentPricing} />}
                {item.type === "guide"   && <GuideExpandedCard   sel={item.selectionData} groupSize={itinerary.groupSize} />}
                {item.type === "permit"  && <PermitExpandedCard  sel={item.selectionData} />}
                {item.type === "activity"&& <ActivityExpandedCard sel={item.selectionData} hasAgent={itinerary.hasAgentPricing} />}
              </ExpandableDayItemRow>
            ))}

            <button
              onClick={() => setShowTypePicker(true)}
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 14px", borderRadius: 10, border: "1.5px dashed #E2E8F0", background: "none", cursor: "pointer", color: "#94A3B8", fontSize: 12, fontWeight: 600 }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = accent; e.currentTarget.style.color = accent; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "#E2E8F0"; e.currentTarget.style.color = "#94A3B8"; }}
            >
              <Plus size={14} /> Add item
            </button>
          </div>
        )}
      </div>

      {showTypePicker && <TypePickerModal onSelect={t => { setAddingType(t); setShowTypePicker(false); }} onClose={() => setShowTypePicker(false)} />}
      {addingType && <ItemSearchModal type={addingType} onSelect={handleItemSelected} onBack={() => { setAddingType(null); setShowTypePicker(true); }} onClose={() => setAddingType(null)} />}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Pricing table (excel-style) — extended with agent pricing for hotels
// ─────────────────────────────────────────────────────────────────────────────

type ColumnDef = { label: string; render: (row: any) => ReactNode; align?: "right" };
type Section   = { key: string; label: string; icon: FC<any>; color: string; bg: string; rows: any[]; columns: ColumnDef[]; total?: number };

function ExcelPricingTable({
  pricing, groupSize, hasGitFit, hasAgent,
}: {
  pricing: ReturnType<typeof computePricingBreakdown>;
  groupSize: number;
  hasGitFit: boolean;
  hasAgent: boolean;
}) {
  const thStyle: React.CSSProperties = { padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "#64748B", textAlign: "left", borderBottom: "2px solid #E2E8F0", borderRight: "1px solid #F1F5F9", background: "#F8FAFC", whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: "0.05em" };
  const tdStyle: React.CSSProperties = { padding: "8px 12px", fontSize: 12, color: "#334155", borderBottom: "1px solid #F1F5F9", borderRight: "1px solid #F1F5F9", verticalAlign: "middle" };
  const numStyle: React.CSSProperties = { ...tdStyle, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" };

  const fmt = (n: number, currency = "USD") => fmtCur(n, currency);

  const hotelTotal     = pricing.hotels.reduce((s, r) => s + r.totalRoomPrice, 0);
  const transportTotal = pricing.transports.reduce((s, r) => s + r.totalPrice, 0);
  const airlineTotal   = pricing.airlines.reduce((s, r) => s + r.sellingPrice, 0);
  const guideTotal     = pricing.guides.reduce((s, r) => s + r.totalPrice, 0);
  const permitTotal    = pricing.permits.reduce((s, r) => s + r.totalUsd, 0);
  const activityTotal  = pricing.activities.reduce((s, r) => s + (r.sellingPrice ?? 0), 0);
  const grandTotal     = hotelTotal + transportTotal + airlineTotal + guideTotal + permitTotal + activityTotal;

  // Build hotel columns — always show Nett, FIT, GIT if hasGitFit, Selling, Per Person, Tier
  // Then if hasAgent, add expandable agent pricing sub-rows
  const hotelCols: ColumnDef[] = [
    { label: "Day",        render: (r: any) => <span style={{ fontWeight: 700 }}>Day {r.dayNumber}</span> },
    { label: "Hotel",      render: (r: any) => r.vendorName },
    { label: "Room Type",  render: (r: any) => r.roomTypeName },
    { label: "Capacity",   render: (r: any) => `${r.capacity} pax`, align: "right" },
    { label: "Nett",       render: (r: any) => <span style={{ color: "#64748B" }}>{fmt(r.nettPayable)}</span>, align: "right" },
    ...(hasGitFit ? [
      { label: "FIT", render: (r: any) => <span style={{ color: "#D97706" }}>{fmt(r.fitPrice)}</span>, align: "right" as const },
      { label: "GIT", render: (r: any) => <span style={{ color: "#16A34A" }}>{fmt(r.gitPrice)}</span>, align: "right" as const },
    ] : []),
    { label: "Selling",    render: (r: any) => <span style={{ fontWeight: 700, color: "#4F46E5" }}>{fmt(r.totalRoomPrice)}</span>, align: "right" },
    { label: "Per Person", render: (r: any) => <span style={{ fontWeight: 700, color: "#0F172A" }}>{fmt(r.perPersonPrice)}</span>, align: "right" },
    { label: "Tier", render: (r: any) => (
      <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: r.pricingType === "git" ? "#dcfce7" : r.pricingType === "fit" ? "#fef3c7" : r.pricingType === "agent" ? "#f3e8ff" : "#f1f5f9", color: r.pricingType === "git" ? "#16a34a" : r.pricingType === "fit" ? "#d97706" : r.pricingType === "agent" ? "#7c3aed" : "#64748b" }}>
        {r.pricingType?.toUpperCase()}
      </span>
    )},
  ];

  const sections: Section[] = ([
    {
      key: "hotels", label: "Accommodation", icon: Hotel, color: "#4F46E5", bg: "#EEF2FF",
      rows: pricing.hotels, total: hotelTotal,
      columns: hotelCols,
    },
    {
      key: "transport", label: "Transport", icon: Bus, color: "#EA580C", bg: "#FFF7ED",
      rows: pricing.transports, total: transportTotal,
      columns: [
        { label: "Day",      render: (r: any) => <span style={{ fontWeight: 700 }}>Day {r.dayNumber}</span> },
        { label: "Service",  render: (r: any) => r.vendorName },
        { label: "Vehicle",  render: (r: any) => r.vehicleType },
        { label: "Reserved", render: (r: any) => <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: r.isReserved ? "#fff7ed" : "#f1f5f9", color: r.isReserved ? "#ea580c" : "#64748b" }}>{r.isReserved ? "YES" : "NO"}</span> },
        { label: "Total",    render: (r: any) => <span style={{ fontWeight: 700, color: "#EA580C" }}>{fmt(r.totalPrice)}</span>, align: "right" },
      ] satisfies ColumnDef[],
    },
    {
      key: "airlines", label: "Airlines", icon: Plane, color: "#0891B2", bg: "#F0F9FF",
      rows: pricing.airlines, total: airlineTotal,
      columns: [
        { label: "Day",           render: (r: any) => <span style={{ fontWeight: 700 }}>Day {r.dayNumber}</span> },
        { label: "Airline",       render: (r: any) => r.vendorName },
        { label: "Sector",        render: (r: any) => r.sectorName },
        { label: "Selling Price", render: (r: any) => <span style={{ fontWeight: 700, color: "#0891B2" }}>{fmt(r.sellingPrice, r.currency)}</span>, align: "right" },
        ...(hasAgent ? [{ label: "Agent Price", render: (r: any) => r.agentPrice != null ? <span style={{ fontWeight: 700, color: "#7C3AED" }}>{fmt(r.agentPrice, r.currency)}</span> : <span style={{ color: "#CBD5E1" }}>—</span>, align: "right" as const }] : []),
      ] satisfies ColumnDef[],
    },
    {
      key: "guides", label: "Guides & Staff", icon: UserCheck, color: "#16A34A", bg: "#F0FDF4",
      rows: pricing.guides, total: guideTotal,
      columns: [
        { label: "Day",                        render: (r: any) => <span style={{ fontWeight: 700 }}>Day {r.dayNumber}</span> },
        { label: "Service",                    render: (r: any) => r.serviceName },
        { label: "Role",                       render: (r: any) => r.roleName ?? "—" },
        { label: "Per Day",                    render: (r: any) => fmt(r.paymentPerDay), align: "right" },
        { label: "Total",                      render: (r: any) => <span style={{ fontWeight: 700, color: "#16A34A" }}>{fmt(r.totalPrice)}</span>, align: "right" },
        { label: `Per Person (÷${groupSize})`, render: (r: any) => r.perPersonPrice != null ? <span style={{ fontWeight: 700 }}>{fmt(r.perPersonPrice)}</span> : "—", align: "right" },
      ] satisfies ColumnDef[],
    },
    {
      key: "permits", label: "Permits", icon: FileText, color: "#E11D48", bg: "#FFF1F2",
      rows: pricing.permits, total: permitTotal,
      columns: [
        { label: "Day",         render: (r: any) => <span style={{ fontWeight: 700 }}>Day {r.dayNumber}</span> },
        { label: "Service",     render: (r: any) => r.serviceName },
        { label: "Permit Name", render: (r: any) => r.permitName ?? "—" },
        { label: "Total (NPR)", render: (r: any) => fmt(r.totalNpr, "NPR"), align: "right" },
        { label: "Total (USD)", render: (r: any) => <span style={{ fontWeight: 700, color: "#E11D48" }}>{fmt(r.totalUsd)}</span>, align: "right" },
      ] satisfies ColumnDef[],
    },
    {
      key: "activities", label: "Activities", icon: Activity, color: "#7C3AED", bg: "#F5F3FF",
      rows: pricing.activities, total: activityTotal,
      columns: [
        { label: "Day",           render: (r: any) => <span style={{ fontWeight: 700 }}>Day {r.dayNumber}</span> },
        { label: "Activity",      render: (r: any) => r.activityName },
        { label: "Selling Price", render: (r: any) => r.sellingPrice != null ? <span style={{ fontWeight: 700, color: "#7C3AED" }}>{fmt(r.sellingPrice, r.currency)}</span> : <span style={{ color: "#CBD5E1" }}>—</span>, align: "right" },
        ...(hasAgent ? [{ label: "Agent Price", render: (r: any) => r.agentPrice != null ? <span style={{ fontWeight: 700, color: "#0891B2" }}>{fmt(r.agentPrice, r.currency)}</span> : <span style={{ color: "#CBD5E1" }}>—</span>, align: "right" as const }] : []),
      ] satisfies ColumnDef[],
    },
  ] as Section[]).filter(s => s.rows.length > 0);

  if (sections.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8" }}>
        <FileText size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
        <div style={{ fontSize: 14, fontWeight: 600 }}>No pricing data yet</div>
        <div style={{ fontSize: 12, marginTop: 4 }}>Add items to days to see the breakdown</div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {[
          { label: "Grand Total",  value: fmt(grandTotal),                                    sub: "All services combined", bg: "#0F172A", valueColor: "#fff",    subColor: "#64748B" },
          { label: "Per Person",   value: fmt(grandTotal / Math.max(groupSize, 1)),            sub: `÷ ${groupSize} travelers`, bg: "#EFF6FF", valueColor: "#1D4ED8", subColor: "#94A3B8" },
          { label: "Total Items",  value: String(sections.reduce((s, sec) => s + sec.rows.length, 0)), sub: "Across all days", bg: "#F8FAFC", valueColor: "#0F172A", subColor: "#94A3B8" },
        ].map(card => (
          <div key={card.label} style={{ borderRadius: 14, padding: "16px 18px", background: card.bg, border: card.bg === "#0F172A" ? "none" : "1px solid #F1F5F9" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{card.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: card.valueColor }}>{card.value}</div>
            <div style={{ fontSize: 11, color: card.subColor, marginTop: 2 }}>{card.sub}</div>
          </div>
        ))}
      </div>

      {sections.map(section => {
        const Icon = section.icon;
        const isHotels = section.key === "hotels";

        return (
          <div key={section.key}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 8, background: section.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon size={14} color={section.color} />
              </div>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{section.label}</span>
              <span style={{ fontSize: 11, color: "#94A3B8" }}>({section.rows.length} items)</span>
              <div style={{ flex: 1 }} />
              <span style={{ fontSize: 13, fontWeight: 800, color: section.color }}>{fmt(section.total ?? 0)}</span>
            </div>

            <div style={{ borderRadius: 12, border: "1px solid #E2E8F0", overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "auto" }}>
                  <thead>
                    <tr>
                      {section.columns.map(col => (
                        <th key={col.label} style={{ ...thStyle, textAlign: col.align === "right" ? "right" : "left" }}>{col.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.rows.map((row, ri) => (
                      <React.Fragment key={`row-${ri}`}>
                        {/* Main data row */}
                        <tr
                          key={`row-${ri}`}
                          style={{ background: ri % 2 === 1 ? "#FAFAFA" : "#fff" }}
                          onMouseEnter={e => (e.currentTarget.style.background = `${section.bg}80`)}
                          onMouseLeave={e => (e.currentTarget.style.background = ri % 2 === 1 ? "#FAFAFA" : "#fff")}
                        >
                          {section.columns.map((col, ci) => (
                            <td key={ci} style={col.align === "right" ? numStyle : tdStyle}>{col.render(row)}</td>
                          ))}
                        </tr>

                        {/* Agent pricing sub-rows for hotels */}
                        {isHotels && hasAgent && Array.isArray(row.agentPricing) && row.agentPricing.length > 0 && (
                          row.agentPricing.map((ap: any, ai: number) => {
                            const markup = Number(ap.markup ?? 0);
                            const agentSelling = applyAgentMarkup(row.totalRoomPrice, markup);
                            const agentPerPerson = agentSelling / Math.max(row.capacity, 1);
                            return (
                              <tr key={`agent-${ri}-${ai}`} style={{ background: "#F5F3FF" }}>
                                <td style={{ ...tdStyle, paddingLeft: 28, borderLeft: "3px solid #7C3AED" }}>
                                  <span style={{ fontSize: 10, color: "#7C3AED", fontWeight: 700 }}>↳ Agent</span>
                                </td>
                                <td style={{ ...tdStyle, fontSize: 11, color: "#7C3AED", fontWeight: 600 }} colSpan={2}>{ap.agent}</td>
                                <td style={tdStyle}></td>
                                {/* Nett col (same) */}
                                <td style={{ ...numStyle, color: "#94A3B8", fontSize: 11 }}>{fmt(row.nettPayable)}</td>
                                {/* FIT/GIT cols if present */}
                                {hasGitFit && <td style={tdStyle}></td>}
                                {hasGitFit && <td style={tdStyle}></td>}
                                {/* Agent Selling */}
                                <td style={{ ...numStyle, color: "#7C3AED", fontWeight: 800 }}>{fmt(agentSelling)}</td>
                                {/* Per Person */}
                                <td style={{ ...numStyle, color: "#7C3AED", fontWeight: 800 }}>{fmt(agentPerPerson)}</td>
                                {/* Tier */}
                                <td style={tdStyle}>
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: "#DDD6FE", color: "#7C3AED" }}>
                                    AGENT +{markup}%
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </React.Fragment>
                    ))}
                    {/* Subtotal row */}
                    <tr style={{ background: section.bg }}>
                      <td style={{ ...tdStyle, fontWeight: 700, color: section.color }} colSpan={section.columns.length - 1}>Subtotal — {section.label}</td>
                      <td style={{ ...numStyle, fontWeight: 800, color: section.color }}>{fmt(section.total ?? 0)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })}

      {/* Grand total footer */}
      <div style={{ borderRadius: 14, background: "#0F172A", padding: "18px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#94A3B8" }}>Grand Total (USD)</div>
          <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{groupSize} travelers · all services</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#fff" }}>{fmt(grandTotal)}</div>
          <div style={{ fontSize: 12, color: "#64748B" }}>{fmt(grandTotal / Math.max(groupSize, 1))} per person</div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Right panel day summary item
// ─────────────────────────────────────────────────────────────────────────────

function RightDayItem({ day, isActive, onClick }: { day: ItineraryDay; isActive: boolean; onClick: () => void }) {
  const { accent, bg } = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
  const count = (day.hotelSelections?.filter(h => h.vendorId)?.length ?? 0)
    + (day.transportSelections?.filter(t => t.vendorId)?.length ?? 0)
    + (day.airlineSelections?.filter(a => a.vendorId)?.length ?? 0)
    + (day.guideSelections?.filter(g => g.serviceId)?.length ?? 0)
    + (day.permitSelections?.filter(p => p.serviceId)?.length ?? 0)
    + (day.activitySelections?.filter(a => a.activityId)?.length ?? 0);
  return (
    <button
      onClick={onClick}
      style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "9px 10px", borderRadius: 10, border: "none", background: isActive ? bg : "none", cursor: "pointer", textAlign: "left" }}
      onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = "#F8FAFC"; }}
      onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = "none"; }}
    >
      <div style={{ width: 26, height: 26, borderRadius: 8, background: isActive ? accent : "#F1F5F9", color: isActive ? "#fff" : "#64748B", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>
        {day.dayNumber}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: isActive ? "#0F172A" : "#475569", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{day.title || `Day ${day.dayNumber}`}</div>
        <div style={{ fontSize: 10, color: "#94A3B8" }}>{count} item{count !== 1 ? "s" : ""}</div>
      </div>
      {isActive && <ChevronRight size={12} color={accent} />}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Save button
// ─────────────────────────────────────────────────────────────────────────────

function SaveBtn({ saving, isDirty, lastSaved, saveError, onSave }: { saving: boolean; isDirty: boolean; lastSaved: Date | null; saveError: string | null; onSave: () => void }) {
  return (
    <button
      onClick={onSave}
      disabled={saving || !isDirty}
      style={{ width: "100%", height: 38, borderRadius: 10, border: "none", background: isDirty ? "#0F172A" : "#F1F5F9", color: isDirty ? "#fff" : "#94A3B8", fontSize: 12, fontWeight: 700, cursor: isDirty ? "pointer" : "not-allowed", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
    >
      {saving
        ? <><Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Saving…</>
        : isDirty
        ? <><Save size={14} /> Save Changes</>
        : lastSaved
        ? <><CheckCircle size={14} /> All Saved</>
        : <><Save size={14} /> Save</>}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────

const NAV_SECTIONS = [
  { id: "overview"  as SectionKey, label: "Overview",  icon: Globe      },
  { id: "itinerary" as SectionKey, label: "Itinerary", icon: LayoutList },
  { id: "pricing"   as SectionKey, label: "Pricing",   icon: Receipt    },
];

export default function PlanItineraryPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [isDirty, setIsDirty]     = useState(false);
  const [section, setSection]     = useState<SectionKey>("itinerary");
  const [activeDay, setActiveDay] = useState(1);
  const [openDays, setOpenDays]   = useState<Record<number, boolean>>({ 1: true });
  const [usdRate, setUsdRate]     = useState<number | null>(null);

  const pendingRef = useRef<Itinerary | null>(null);
  const dayRefs    = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    Promise.all([itineraryApi.get(id as string), getUSDRate()])
      .then(([it, rate]) => { setItinerary(it); setUsdRate(rate); setOpenDays({ 1: true }); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); saveNow(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const mutate = useCallback((updater: (prev: Itinerary) => Itinerary) => {
    setItinerary(prev => {
      if (!prev) return prev;
      const next = updater(prev);
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
  }, []);

  const saveNow = useCallback(async () => {
    const target = pendingRef.current ?? itinerary;
    if (!target) return;
    setSaving(true); setSaveError(null);
    try {
      const updated = await itineraryApi.savePlan(target.id, { days: target.days, agentOverride: target.agentOverride ?? undefined });
      setItinerary(prev => prev ? { ...prev, days: updated.days } : prev);
      setIsDirty(false); setLastSaved(new Date()); pendingRef.current = null;
    } catch (e: any) { setSaveError(e?.message ?? "Save failed"); }
    finally { setSaving(false); }
  }, [itinerary]);

  const handleDayUpdate = useCallback((updatedDay: ItineraryDay) => {
    mutate(prev => ({ ...prev, days: prev.days.map(d => d.dayNumber === updatedDay.dayNumber ? updatedDay : d) }));
  }, [mutate]);

  const scrollToDay = useCallback((num: number) => {
    setActiveDay(num);
    setOpenDays(prev => ({ ...prev, [num]: true }));
    setTimeout(() => dayRefs.current[num]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, []);

  const pricing = itinerary
    ? computePricingBreakdown(itinerary.days, itinerary.groupSize, itinerary.hasGitFitPricing, itinerary.hasAgentPricing)
    : null;

  const grandTotal = pricing
    ? pricing.hotels.reduce((s, r) => s + r.totalRoomPrice, 0)
      + pricing.transports.reduce((s, r) => s + r.totalPrice, 0)
      + pricing.airlines.reduce((s, r) => s + r.sellingPrice, 0)
      + pricing.guides.reduce((s, r) => s + r.totalPrice, 0)
      + pricing.permits.reduce((s, r) => s + r.totalUsd, 0)
      + pricing.activities.reduce((s, r) => s + (r.sellingPrice ?? 0), 0)
    : 0;

  if (loading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <Loader2 size={32} color="#3B82F6" style={{ animation: "spin 1s linear infinite" }} />
        <p style={{ color: "#94A3B8", fontSize: 13 }}>Loading itinerary…</p>
      </div>
    </div>
  );

  if (!itinerary) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
      <div style={{ textAlign: "center" }}>
        <p style={{ color: "#64748B", fontSize: 14, marginBottom: 12 }}>Itinerary not found.</p>
        <button onClick={() => router.push("/itinerary/all")} style={{ color: "#3B82F6", fontWeight: 600, fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>← Back</button>
      </div>
    </div>
  );

  const days = itinerary.days ?? [];

  return (
    <div style={{ display: "flex", height: "100vh", overflow: "hidden", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", background: "#F8FAFC", color: "#0F172A" }}>
      <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>

      {/* ─── LEFT SIDEBAR ─── */}
      <aside style={{ width: 240, flexShrink: 0, background: "#fff", borderRight: "1px solid #F1F5F9", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
        <div style={{ padding: "16px 16px 12px", borderBottom: "1px solid #F8FAFC" }}>
          <button onClick={() => router.push("/itinerary/all")} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "#94A3B8", fontSize: 12, fontWeight: 500, marginBottom: 14, padding: 0 }}>
            <ArrowLeft size={14} /> All Itineraries
          </button>
          <div style={{ background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%)", borderRadius: 14, padding: 14, color: "#fff" }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8, lineHeight: 1.3, wordBreak: "break-word" }}>{itinerary.title}</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
              <span style={{ fontSize: 10, background: "rgba(255,255,255,0.12)", borderRadius: 6, padding: "3px 7px", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}><BarChart2 size={9} /> {itinerary.numberOfDays}D</span>
              <span style={{ fontSize: 10, background: "rgba(255,255,255,0.12)", borderRadius: 6, padding: "3px 7px", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}><Users size={9} /> {itinerary.groupSize} PAX</span>
              {itinerary.hasGitFitPricing && <span style={{ fontSize: 10, background: "rgba(251,191,36,0.2)", color: "#FCD34D", borderRadius: 6, padding: "3px 7px" }}>GIT/FIT</span>}
              {itinerary.hasAgentPricing && <span style={{ fontSize: 10, background: "rgba(34,197,94,0.2)", color: "#86EFAC", borderRadius: 6, padding: "3px 7px" }}>Agent</span>}
            </div>
            <StatusPill status={(itinerary.status ?? "draft") as StatusKey} />
          </div>
        </div>

        <div style={{ padding: "10px 12px", borderBottom: "1px solid #F8FAFC" }}>
          {NAV_SECTIONS.map(({ id: sid, label, icon: Icon }) => (
            <button key={sid} onClick={() => setSection(sid)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderRadius: 8, border: "none", background: section === sid ? "#EFF6FF" : "none", cursor: "pointer", fontSize: 13, fontWeight: section === sid ? 700 : 500, color: section === sid ? "#1D4ED8" : "#64748B", marginBottom: 1, textAlign: "left" }}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px" }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#CBD5E1", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>Day Navigation</div>
          {days.map(day => (
            <button
              key={day.dayNumber}
              onClick={() => { setSection("itinerary"); scrollToDay(day.dayNumber); }}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 10, border: "none", background: activeDay === day.dayNumber ? "#EFF6FF" : "none", cursor: "pointer", textAlign: "left", marginBottom: 1 }}
              onMouseEnter={e => { if (activeDay !== day.dayNumber) e.currentTarget.style.background = "#F8FAFC"; }}
              onMouseLeave={e => { if (activeDay !== day.dayNumber) e.currentTarget.style.background = "none"; }}
            >
              <div style={{ width: 26, height: 26, borderRadius: 8, background: activeDay === day.dayNumber ? DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length].accent : "#F1F5F9", color: activeDay === day.dayNumber ? "#fff" : "#64748B", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>
                {day.dayNumber}
              </div>
              <span style={{ fontSize: 12, fontWeight: activeDay === day.dayNumber ? 700 : 500, color: activeDay === day.dayNumber ? "#1D4ED8" : "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {day.title || `Day ${day.dayNumber}`}
              </span>
            </button>
          ))}
        </div>

        <div style={{ padding: "12px 14px", borderTop: "1px solid #F1F5F9" }}>
          <SaveBtn saving={saving} isDirty={isDirty} lastSaved={lastSaved} saveError={saveError} onSave={saveNow} />
          {saveError && <p style={{ fontSize: 11, color: "#EF4444", textAlign: "center", marginTop: 6 }}>{saveError}</p>}
          {isDirty && !saving && <p style={{ fontSize: 10, color: "#F59E0B", textAlign: "center", marginTop: 6, fontWeight: 600 }}>Unsaved changes · ⌘S</p>}
          {lastSaved && !isDirty && <p style={{ fontSize: 10, color: "#94A3B8", textAlign: "center", marginTop: 6 }}>Saved {lastSaved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
        </div>
      </aside>

      {/* ─── CENTER ─── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <header style={{ height: 56, flexShrink: 0, background: "#fff", borderBottom: "1px solid #F1F5F9", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px" }}>
          <nav style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#94A3B8" }}>
            <button onClick={() => router.push("/itinerary/all")} style={{ background: "none", border: "none", cursor: "pointer", color: "#94A3B8", fontWeight: 500, fontSize: 12 }}>Itineraries</button>
            <ChevronRight size={13} />
            <span style={{ fontWeight: 600, color: "#475569", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{itinerary.title}</span>
            <ChevronRight size={13} />
            <span style={{ fontWeight: 700, color: "#0F172A", textTransform: "capitalize" }}>{section}</span>
          </nav>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", background: "#F8FAFC", borderRadius: 10, padding: 3, gap: 2 }}>
              {NAV_SECTIONS.map(({ id: sid, label, icon: Icon }) => (
                <button key={sid} onClick={() => setSection(sid)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: section === sid ? "#fff" : "none", boxShadow: section === sid ? "0 1px 4px rgba(0,0,0,0.08)" : "none", cursor: "pointer", fontSize: 12, fontWeight: section === sid ? 700 : 500, color: section === sid ? "#0F172A" : "#64748B" }}>
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            <button style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 9, border: "1px solid #E2E8F0", background: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer", color: "#334155" }}>
              <Share2 size={13} /> Share
            </button>
          </div>
        </header>

        <div style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ maxWidth: 800, margin: "0 auto", padding: "28px 32px" }}>

            {/* ── ITINERARY ── */}
            {section === "itinerary" && (
              <>
                <div style={{ marginBottom: 24 }}>
                  <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 6px", color: "#0F172A" }}>Itinerary Plan</h1>
                  <div style={{ fontSize: 13, color: "#64748B", display: "flex", alignItems: "center", gap: 10 }}>
                    <span>{itinerary.numberOfDays} day{itinerary.numberOfDays !== 1 ? "s" : ""}</span>
                    <span>·</span><span>{itinerary.groupSize} travelers</span>
                    {itinerary.hasGitFitPricing && <><span>·</span><span>GIT/FIT pricing</span></>}
                    {itinerary.hasAgentPricing && <><span>·</span><span>Agent pricing</span></>}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
                  {[
                    { label: "Total Days",   value: String(itinerary.numberOfDays), Icon: Calendar,   color: "#3B82F6" },
                    { label: "PAX",          value: String(itinerary.groupSize),    Icon: Users,      color: "#8B5CF6" },
                    { label: "Days Planned", value: String(days.filter(d =>
                      ((d.hotelSelections?.filter(h => h.vendorId)?.length ?? 0)
                        + (d.transportSelections?.filter(t => t.vendorId)?.length ?? 0)
                        + (d.airlineSelections?.filter(a => a.vendorId)?.length ?? 0)
                        + (d.guideSelections?.filter(g => g.serviceId)?.length ?? 0)
                        + (d.permitSelections?.filter(p => p.serviceId)?.length ?? 0)
                        + (d.activitySelections?.filter(a => a.activityId)?.length ?? 0)) > 0
                    ).length), Icon: MapPin, color: "#10B981" },
                    { label: "Est. Total",   value: fmtUSD(grandTotal),             Icon: DollarSign, color: "#F59E0B" },
                  ].map(({ label, value, Icon, color }) => (
                    <div key={label} style={{ background: "#fff", borderRadius: 14, padding: "14px 16px", border: "1px solid #F1F5F9" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 600, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
                        <div style={{ width: 28, height: 28, borderRadius: 8, background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Icon size={13} color={color} />
                        </div>
                      </div>
                      <div style={{ fontSize: 20, fontWeight: 800, color: "#0F172A" }}>{value}</div>
                    </div>
                  ))}
                </div>

                {days.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8", border: "2px dashed #E2E8F0", borderRadius: 16 }}>
                    <LayoutList size={36} style={{ marginBottom: 12, opacity: 0.3 }} />
                    <div style={{ fontSize: 15, fontWeight: 600, color: "#64748B" }}>No days yet</div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>Go back and set the number of days first.</div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {days.map(day => (
                      <div key={day.dayNumber} ref={el => { dayRefs.current[day.dayNumber] = el; }}>
                        <DayAccordionNew
                          day={day}
                          itinerary={itinerary}
                          isOpen={!!openDays[day.dayNumber]}
                          isActive={activeDay === day.dayNumber}
                          onToggle={() => setOpenDays(prev => ({ ...prev, [day.dayNumber]: !prev[day.dayNumber] }))}
                          onActivate={() => setActiveDay(day.dayNumber)}
                          onUpdateDay={handleDayUpdate}
                          usdRate={usdRate}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── OVERVIEW ── */}
            {section === "overview" && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 6px", color: "#0F172A" }}>Overview</h1>
                <p style={{ color: "#64748B", fontSize: 13, marginBottom: 24 }}>Trip summary at a glance.</p>
                <div style={{ background: "#fff", borderRadius: 16, padding: 24, border: "1px solid #F1F5F9" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                    {[
                      { label: "Trip Name",     value: itinerary.title },
                      { label: "Group Size",    value: `${itinerary.groupSize} travelers` },
                      { label: "Total Days",    value: `${itinerary.numberOfDays} days` },
                      { label: "Status",        value: itinerary.status ?? "draft" },
                      { label: "GIT/FIT",       value: itinerary.hasGitFitPricing ? "Enabled" : "Disabled" },
                      { label: "Agent Pricing", value: itinerary.hasAgentPricing ? "Enabled" : "Disabled" },
                      { label: "Est. Total",    value: `${fmtUSD(grandTotal)} USD` },
                      { label: "Per Person",    value: `${fmtUSD(grandTotal / Math.max(itinerary.groupSize, 1))} USD` },
                    ].map(({ label, value }) => (
                      <div key={label} style={{ borderBottom: "1px solid #F8FAFC", paddingBottom: 14 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{label}</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#0F172A" }}>{value}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── PRICING ── */}
            {section === "pricing" && pricing && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 6px", color: "#0F172A" }}>Pricing Breakdown</h1>
                <p style={{ color: "#64748B", fontSize: 13, marginBottom: 24 }}>Full cost analysis · {itinerary.groupSize} PAX</p>
                <ExcelPricingTable
                  pricing={pricing}
                  groupSize={itinerary.groupSize}
                  hasGitFit={itinerary.hasGitFitPricing}
                  hasAgent={itinerary.hasAgentPricing}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── RIGHT PANEL ─── */}
      <aside style={{ width: 210, flexShrink: 0, background: "#fff", borderLeft: "1px solid #F1F5F9", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
        <div style={{ padding: "16px 14px 10px", borderBottom: "1px solid #F8FAFC" }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#CBD5E1", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Day Summary</div>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "6px 10px" }}>
          {days.map(day => (
            <RightDayItem key={day.dayNumber} day={day} isActive={activeDay === day.dayNumber} onClick={() => { setSection("itinerary"); scrollToDay(day.dayNumber); }} />
          ))}
        </div>
        <div style={{ padding: 14, borderTop: "1px solid #F1F5F9" }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#CBD5E1", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Cost Summary</div>
          <div style={{ background: "#F8FAFC", borderRadius: 12, padding: 12, marginBottom: 10 }}>
            {pricing && [
              { label: "Hotels",     v: pricing.hotels.reduce((s, r) => s + r.totalRoomPrice, 0) },
              { label: "Transport",  v: pricing.transports.reduce((s, r) => s + r.totalPrice, 0) },
              { label: "Airlines",   v: pricing.airlines.reduce((s, r) => s + r.sellingPrice, 0) },
              { label: "Guides",     v: pricing.guides.reduce((s, r) => s + r.totalPrice, 0) },
              { label: "Permits",    v: pricing.permits.reduce((s, r) => s + r.totalUsd, 0) },
              { label: "Activities", v: pricing.activities.reduce((s, r) => s + (r.sellingPrice ?? 0), 0) },
            ].filter(r => r.v > 0).map(({ label, v }) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: 11, color: "#64748B" }}>{label}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#0F172A" }}>{fmtUSD(v)}</span>
              </div>
            ))}
            <div style={{ borderTop: "1px solid #E2E8F0", paddingTop: 8, marginTop: 4, display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>Total</span>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#0F172A" }}>{fmtUSD(grandTotal)}</span>
            </div>
          </div>
          <button
            onClick={() => setSection("pricing")}
            style={{ width: "100%", height: 34, borderRadius: 9, border: "none", background: "#EFF6FF", color: "#1D4ED8", fontSize: 11, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
          >
            <Receipt size={12} /> Full Breakdown
          </button>
        </div>
      </aside>
    </div>
  );
}