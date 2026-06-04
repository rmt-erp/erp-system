"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Globe, LayoutList,
  CheckCircle, ChevronDown, ChevronRight,
  Users, BarChart2, Edit3, X, Check, Plus, Trash2,
  Search, Share2, Calendar,
  MapPin, ArrowRight,
} from "lucide-react";
import { itineraryApi, Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";
import { apiClient } from "@/lib/api/client";
import { buildSelectionPricing, buildHotelPricing } from "../../components/ResolvePricing";
import { InventoryAgentItem, inventoryApi } from "@/lib/api/vendorApi";
import { fetchServiceCategories } from "@/lib/api/serviceApi";
import { ClientItinerary } from "../../components/ClientItinerary";
import { OfficeItinerary } from "../../components/OfficeItinerary";

// ─────────────────────────────────────────────────────────────────────────────  
// Types
// ─────────────────────────────────────────────────────────────────────────────

type SectionKey = "overview" | "itinerary" | "client-preview" | "office-preview";
type StatusKey   = "draft" | "confirmed" | "cancelled";
type AddItemType = "hotel" | "transport" | "airline" | "guide" | "permit" | "activity";

interface SelectOption {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
  raw?: any;
}

// Hotel room types resolved from inventory
// Hotel room types resolved from inventory
interface ResolvedRoomType {
  roomTypeName: string;
  capacity: number;
  nettPayable: Record<string, number>;
  fit: Record<string, number>;
  git: Record<string, number>;
}

// A season with its room-type tiers (nettPayable keys become room-type options)
interface HotelSeasonSlot {
  name: string;
  dateFrom?: string;
  dateTo?: string;
  roomTypes: ResolvedRoomType[];
}

// An inventory slot from vendor.hotelRooms (name + quantity) enriched with seasons
interface HotelInventorySlot {
  name: string;
  quantity: number;
  seasons: HotelSeasonSlot[];
  roomTypes: ResolvedRoomType[];
}

// A room type selected/assigned for booking
interface AssignedRoomType {
  roomTypeName: string;
  capacity: number;
  _quantity: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_META: Record<StatusKey, { bg: string; text: string; dot: string }> = {
  draft:     { bg: "#F1F5F9", text: "#64748B", dot: "#94A3B8" },
  confirmed: { bg: "#F0FDF4", text: "#16A34A", dot: "#22C55E" },
  cancelled: { bg: "#FFF1F2", text: "#E11D48", dot: "#FB7185" },
};

const TYPE_META: Record<AddItemType, { label: string; bg: string; text: string; accent: string }> = {
  hotel:     { label: "Hotel",     bg: "#EEF2FF", text: "#4F46E5", accent: "#6366F1" },
  transport: { label: "Transport", bg: "#FFF7ED", text: "#EA580C", accent: "#F97316" },
  airline:   { label: "Airline",   bg: "#F0F9FF", text: "#0891B2", accent: "#06B6D4" },
  guide:     { label: "Guide",     bg: "#F0FDF4", text: "#16A34A", accent: "#22C55E" },
  permit:    { label: "Permit",    bg: "#FFF1F2", text: "#E11D48", accent: "#F43F5E" },
  activity:  { label: "Activity",  bg: "#F5F3FF", text: "#7C3AED", accent: "#8B5CF6" },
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
// Inventory Room Type
// ─────────────────────────────────────────────────────────────────────────────

interface InventoryRoomType {
  id: string;
  name: string;
  capacity: number | null;
  sortOrder?: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Auto-assignment helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Auto-assign rooms given a list of resolved room types and group size.
 * Default: prefer capacity-2. Assign ceil(groupSize/2) of them.
 * groupSize=1: prefer capacity-1, fallback capacity-2, fallback first.
 */
function autoAssignRooms(roomTypes: ResolvedRoomType[], groupSize: number): AssignedRoomType[] {
  if (!roomTypes.length || groupSize < 1) return [];

  // Exclude Extra Bed room types — they are supplements, not primary room choices
  const filtered = roomTypes.filter(r => !r.roomTypeName.toLowerCase().includes("extra"));
  const types = filtered.length ? filtered : roomTypes; // fall back to all if filtering leaves nothing

  if (groupSize === 1) {
    const single = types.find(r => r.capacity === 1)
      ?? types.find(r => r.capacity === 2)
      ?? types[0];
    return single ? [{ roomTypeName: single.roomTypeName, capacity: single.capacity, _quantity: 1 }] : [];
  }

  // Prefer capacity-2
  const doubleRoom = types.find(r => r.capacity === 2);
  if (doubleRoom) {
    const qty = Math.ceil(groupSize / 2);
    return [{ roomTypeName: doubleRoom.roomTypeName, capacity: doubleRoom.capacity, _quantity: qty }];
  }

  // Fallback: smallest capacity >= 2, else largest available
  const sorted = [...types].sort((a, b) => a.capacity - b.capacity);
  const best = sorted.find(r => r.capacity >= 2) ?? sorted[sorted.length - 1];
  const qty = Math.ceil(groupSize / (best.capacity || 1));
  return [{ roomTypeName: best.roomTypeName, capacity: best.capacity, _quantity: qty }];
}

/**
 * Resolve capacity for a vendor room type by matching its roomTypeName
 * against inventory room types. Falls back to 2 if no match found.
 */
function resolveRoomCapacity(roomTypeName: string, inventoryRoomTypes: InventoryRoomType[]): number {
  if (!roomTypeName) return 2;
  const match = inventoryRoomTypes.find(
    rt => rt.name.toLowerCase() === roomTypeName.toLowerCase()
  );
  return match?.capacity ?? 2;
}

/**
 * Infer room capacity from a tier name string like "Single", "Double", "Triple".
 * Falls back to the provided `fallback` capacity if no keyword matches.
 */
function inferCapacityFromTierName(name: string, fallback: number): number {
  const lower = name.toLowerCase();
  if (lower.includes("single"))  return 1;
  if (lower.includes("double"))  return 2;
  if (lower.includes("twin"))    return 2;
  if (lower.includes("triple"))  return 3;
  if (lower.includes("quad"))    return 4;
  if (lower.includes("family"))  return 4;
  return fallback;
}

/**
 * Filter hotels by GIT/FIT pricing availability and minimum room capacity.
 *
 * Agent selection does NOT filter hotels — every hotel with valid GIT/FIT pricing
 * is shown. If the selected agent has pricing configured for a given hotel, that
 * agent-specific selling price will be used automatically at cost calculation time.
 * If not, standard GIT/FIT pricing applies. This means the user always sees all
 * available hotels and never gets a "no results" dead-end due to agent filtering.
 */
function filterHotels(
  vendors: any[],
  gitFitType: "GIT" | "FIT",
  hasAgent: boolean,
  groupSize: number,
  inventoryRoomTypes: InventoryRoomType[],
  selectedAgentIds?: string[],
): any[] {
  const minCap = groupSize >= 2 ? 2 : 1;

  return vendors.filter(v => {
    const rooms: any[] = v.roomTypeRates ?? [];

    const hasValidRoom = rooms.some(r =>
      resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes) >= minCap
    );
    if (!hasValidRoom) return false;

    const hasFitPricing = rooms.some((r: any) => {
      const fitVal = r.fit;
      return fitVal && (typeof fitVal === "object"
        ? Object.values(fitVal).some((x: any) => Number(x) > 0)
        : Number(fitVal) > 0);
    });
    const hasGitPricing = rooms.some((r: any) => {
      const gitVal = r.git;
      return gitVal && (typeof gitVal === "object"
        ? Object.values(gitVal).some((x: any) => Number(x) > 0)
        : Number(gitVal) > 0);
    });

    if (gitFitType === "GIT") return hasGitPricing;
    if (gitFitType === "FIT") return hasFitPricing;
    return true;
  });
}

function findClosestVehicle(vehicleTypes: any[], groupSize: number): any | null {
  if (!vehicleTypes.length) return null;
  const withCap = vehicleTypes.filter(v => v.maxCapacity != null && v.maxCapacity > 0);
  if (!withCap.length) return null;
  const fits = withCap.filter(v => v.maxCapacity >= groupSize).sort((a, b) => a.maxCapacity - b.maxCapacity);
  if (fits.length) return fits[0];
  return withCap.sort((a, b) => b.maxCapacity - a.maxCapacity)[0];
}

function calcVehicleQty(vehicleCap: number, groupSize: number): number {
  return Math.ceil(groupSize / vehicleCap);
}

function calcGuideQty(role: any, groupSize: number): number {
  const cap = role?.maxCapacity;
  if (!cap || cap <= 0) return 1;
  return Math.ceil(groupSize / cap);
}

// ─────────────────────────────────────────────────────────────────────────────
// API helpers
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Service category resolver (cached, fetched once)
// Maps category name keywords → category UUID for server-side filtering
// ─────────────────────────────────────────────────────────────────────────────

let _serviceCategoryCache: { id: string; name: string }[] | null = null;

async function getServiceCategories(): Promise<{ id: string; name: string }[]> {
  if (_serviceCategoryCache) return _serviceCategoryCache;
  try {
    const cats = await fetchServiceCategories();
    _serviceCategoryCache = Array.isArray(cats) ? cats : [];
  } catch {
    _serviceCategoryCache = [];
  }
  return _serviceCategoryCache;
}

async function resolveCategoryId(keyword: string): Promise<string | undefined> {
  const cats = await getServiceCategories();
  const match = cats.find(c => c.name.toLowerCase().includes(keyword.toLowerCase()));
  return match?.id;
}

/** Unwrap a paginated { data: T[], total, page, limit } or plain T[] response */
function unwrapList<T>(responseData: any): T[] {
  if (!responseData) return [];
  if (Array.isArray(responseData)) return responseData as T[];
  if (Array.isArray(responseData.data)) return responseData.data as T[];
  return [];
}

async function fetchInventoryRoomTypes(): Promise<InventoryRoomType[]> {
  try {
    const res = await apiClient.get<any>("/inventory/room-types");
    return unwrapList<any>(res.data).map((rt: any) => ({
      id: rt.id,
      name: rt.name,
      capacity: rt.capacity != null ? Number(rt.capacity) : null,
      sortOrder: rt.sortOrder ?? 0,
    }));
  } catch {
    return [];
  }
}

// Module-level cache for vendor category IDs
let _vendorCategoryCache: { id: string; name: string }[] | null = null;

async function getVendorCategories(): Promise<{ id: string; name: string }[]> {
  if (_vendorCategoryCache) return _vendorCategoryCache;
  try {
    const res = await apiClient.get<any>("/inventory/vendor-categories");
    _vendorCategoryCache = unwrapList<any>(res.data);
  } catch {
    _vendorCategoryCache = [];
  }
  return _vendorCategoryCache!;
}

async function resolveVendorCategoryId(keyword: string): Promise<string | undefined> {
  const cats = await getVendorCategories();
  return cats.find(c => c.name.toLowerCase().includes(keyword.toLowerCase()))?.id;
}

async function fetchHotels(
  search: string,
  gitFitType: "GIT" | "FIT",
  hasAgent: boolean,
  groupSize: number,
  inventoryRoomTypes: InventoryRoomType[],
  selectedAgentIds?: string[],
  page = 1,
  limit = 20,
): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveVendorCategoryId("hotel");
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/vendors", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  // Fallback client-side filter if category wasn't resolved
  const hotels = categoryId ? all : all.filter((v: any) =>
    v.category?.name?.toLowerCase().includes("hotel")
  );
  const filtered = filterHotels(hotels, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds);
  return {
    items: filtered.map((v: any) => ({
      id: v.id,
      label: v.name,
      badge: v.code,
      subtitle: v.city ?? undefined,
      raw: v,
    })),
    total: categoryId ? total : filtered.length,
  };
}

async function fetchVendorsByCategory(categoryKeyword: string, search = "", page = 1, limit = 20): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveVendorCategoryId(categoryKeyword);
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/vendors", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  const filtered = categoryId ? all : all.filter((v: any) => v.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()));
  return {
    items: filtered.map((v: any) => ({ id: v.id, label: v.name, badge: v.code, subtitle: v.city ?? undefined, raw: v })),
    total: categoryId ? total : filtered.length,
  };
}

async function fetchServicesByCategory(categoryKeyword: string, search = "", page = 1, limit = 20): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveCategoryId(categoryKeyword);
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/services", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  // Fallback client-side filter if categoryId wasn't resolved
  const filtered = categoryId ? all : all.filter((s: any) => s.category?.name?.toLowerCase().includes(categoryKeyword.toLowerCase()));
  return {
    items: filtered.map((s: any) => ({ id: s.id, label: s.name, badge: s.code, raw: s })),
    total: categoryId ? total : filtered.length,
  };
}

async function fetchGuideServices(search = "", page = 1, limit = 20): Promise<{ items: SelectOption[]; total: number }> {
  const categoryId = await resolveCategoryId("guide");
  const params: Record<string, any> = { page, limit };
  if (search) params.search = search;
  if (categoryId) params.categoryId = categoryId;
  const res = await apiClient.get<any>("/services", { params });
  const raw = res.data;
  const all = unwrapList<any>(raw);
  const total: number = raw?.total ?? all.length;
  // Fallback: client-side filter if category wasn't resolved
  const guides = categoryId ? all : all.filter((s: any) =>
    s.category?.name?.toLowerCase().includes("guide")
  );
  return {
    items: guides.map((s: any) => {
      const firstRate = s.guideStaffRates?.[0];
      return {
        id: s.id,
        label: s.name,
        badge: s.code,
        subtitle: firstRate?.roleName ? `Role: ${firstRate.roleName}` : undefined,
        raw: s,
      };
    }),
    total: categoryId ? total : guides.length,
  };
}

// Fetch ALL activity services across all pages and group by their `group` field.
// Must fetch all pages because groups are assembled client-side from serviceActivities
// and a single page may not contain representatives of every group.
async function fetchActivityGroups(search = ""): Promise<{ groups: { group: string; services: SelectOption[] }[]; total: number }> {
  try {
    const categoryId = await resolveCategoryId("activit");
    const BATCH = 100;
    let currentPage = 1;
    let totalFetched = 0;
    let grandTotal = 0;
    const allServices: any[] = [];

    while (true) {
      const params: Record<string, any> = { page: currentPage, limit: BATCH };
      if (search) params.search = search;
      if (categoryId) params.categoryId = categoryId;
      const res = await apiClient.get<any>("/services", { params });
      const raw = res.data;
      const batch = unwrapList<any>(raw);
      grandTotal = raw?.total ?? batch.length;
      allServices.push(...batch);
      totalFetched += batch.length;
      if (totalFetched >= grandTotal || batch.length === 0) break;
      currentPage++;
    }

    const services_all = allServices.filter(
      (s: any) => s.serviceActivities && s.serviceActivities.length > 0
    );

    const groupMap = new Map<string, SelectOption[]>();
    for (const svc of services_all) {
      for (const act of (svc.serviceActivities ?? [])) {
        const grp: string = act.group ?? "Other";
        if (search) {
          const q = search.toLowerCase();
          if (
            !svc.name?.toLowerCase().includes(q) &&
            !act.activityName?.toLowerCase().includes(q) &&
            !grp.toLowerCase().includes(q)
          ) continue;
        }
        if (!groupMap.has(grp)) groupMap.set(grp, []);
        const existing = groupMap.get(grp)!;
        if (!existing.find(e => e.id === svc.id)) {
          existing.push({ id: svc.id, label: svc.name, badge: svc.code, raw: svc });
        }
      }
    }

    return {
      groups: Array.from(groupMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([group, services]) => ({ group, services })),
      total: grandTotal,
    };
  } catch {
    return { groups: [], total: 0 };
  }
}

async function fetchInventoryVehicleTypes(): Promise<any[]> {
  try {
    const res = await apiClient.get<any>("/inventory/vehicle-types");
    return unwrapList<any>(res.data).filter((v: any) => v.isActive !== false);
  } catch { return []; }
}

async function fetchInventoryGuideRoles(): Promise<any[]> {
  try {
    const res = await apiClient.get<any>("/inventory/guide-roles");
    return unwrapList<any>(res.data).filter((r: any) => r.isActive !== false);
  } catch { return []; }
}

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
// Type picker modal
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
          {(Object.entries(TYPE_META) as [AddItemType, typeof TYPE_META[AddItemType]][]).map(([type, meta]) => (
            <button
              key={type}
              onClick={() => onSelect(type)}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "16px 12px", borderRadius: 14, border: "1.5px solid #F1F5F9", background: "#FAFAFA", cursor: "pointer", transition: "all 0.15s" }}
              onMouseEnter={e => { e.currentTarget.style.background = meta.bg; e.currentTarget.style.borderColor = meta.accent; }}
              onMouseLeave={e => { e.currentTarget.style.background = "#FAFAFA"; e.currentTarget.style.borderColor = "#F1F5F9"; }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>{meta.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Item search modal
// ─────────────────────────────────────────────────────────────────────────────
const PAGE_SIZE = 20;
const ACTIVITY_VISIBLE_STEP = 20; // how many items to reveal per scroll in activity lists

function ItemSearchModal({
  type, onSelect, onBack, onClose, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds,
}: {
  type: AddItemType;
  onSelect: (opt: SelectOption) => void;
  onBack: () => void;
  onClose: () => void;
  gitFitType: "GIT" | "FIT";
  hasAgent: boolean;
  groupSize: number;
  inventoryRoomTypes: InventoryRoomType[];
  selectedAgentIds?: string[];
}) {
  const meta = TYPE_META[type];
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SelectOption[]>([]);
  const [activityGroups, setActivityGroups] = useState<{ group: string; services: SelectOption[] }[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  // Activity-specific: how many groups / services to show (virtual scroll via slice)
  const [visibleGroupCount, setVisibleGroupCount] = useState(ACTIVITY_VISIBLE_STEP);
  const [visibleServiceCount, setVisibleServiceCount] = useState(ACTIVITY_VISIBLE_STEP);
  const scrollRef = useRef<HTMLDivElement>(null);

  /** Load page 1 fresh (on mount or query change) */
  const loadFresh = useCallback(async (q: string) => {
    setLoading(true);
    setPage(1);
    setItems([]);
    setHasMore(false);
    setVisibleGroupCount(ACTIVITY_VISIBLE_STEP);
    setVisibleServiceCount(ACTIVITY_VISIBLE_STEP);
    try {
      if (type === "activity") {
        const { groups } = await fetchActivityGroups(q);
        setActivityGroups(groups);
        if (q) setSelectedGroup(null);
      } else {
        let result: { items: SelectOption[]; total: number } = { items: [], total: 0 };
        if (type === "hotel")          result = await fetchHotels(q, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds, 1, PAGE_SIZE);
        else if (type === "transport") result = await fetchServicesByCategory("transport", q, 1, PAGE_SIZE);
        else if (type === "airline")   result = await fetchServicesByCategory("airline", q, 1, PAGE_SIZE);
        else if (type === "guide")     result = await fetchGuideServices(q, 1, PAGE_SIZE);
        else if (type === "permit")    result = await fetchServicesByCategory("permit", q, 1, PAGE_SIZE);
        setItems(result.items);
        setTotalCount(result.total);
        setHasMore(result.items.length < result.total);
      }
    } catch { setItems([]); setActivityGroups([]); setHasMore(false); }
    finally { setLoading(false); }
  }, [type, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds]);

  /** Load next page (append) — non-activity only */
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      let result: { items: SelectOption[]; total: number } = { items: [], total: 0 };
      if (type === "hotel")          result = await fetchHotels(query, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds, nextPage, PAGE_SIZE);
      else if (type === "transport") result = await fetchServicesByCategory("transport", query, nextPage, PAGE_SIZE);
      else if (type === "airline")   result = await fetchServicesByCategory("airline", query, nextPage, PAGE_SIZE);
      else if (type === "guide")     result = await fetchGuideServices(query, nextPage, PAGE_SIZE);
      else if (type === "permit")    result = await fetchServicesByCategory("permit", query, nextPage, PAGE_SIZE);
      setItems(prev => {
        const existingIds = new Set(prev.map(i => i.id));
        return [...prev, ...result.items.filter(i => !existingIds.has(i.id))];
      });
      setPage(nextPage);
      setTotalCount(result.total);
      setHasMore(nextPage * PAGE_SIZE < result.total);
    } catch { /* keep existing items */ }
    finally { setLoadingMore(false); }
  }, [loadingMore, hasMore, type, page, query, gitFitType, hasAgent, groupSize, inventoryRoomTypes, selectedAgentIds]);

  // Scroll handler — works for both flat lists and activity group/service lists
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 100;
    if (!nearBottom) return;

    if (type === "activity") {
      if (selectedGroup === null) {
        // Group list: reveal more groups
        setVisibleGroupCount(prev => Math.min(prev + ACTIVITY_VISIBLE_STEP, activityGroups.length));
      } else {
        // Service list inside a group: reveal more services
        const groupServices = activityGroups.find(g => g.group === selectedGroup)?.services ?? [];
        setVisibleServiceCount(prev => Math.min(prev + ACTIVITY_VISIBLE_STEP, groupServices.length));
      }
    } else {
      if (!loadingMore && hasMore) loadMore();
    }
  }, [type, selectedGroup, activityGroups, loadMore, loadingMore, hasMore]);

  // Reset visible counts when group selection changes
  useEffect(() => {
    setVisibleServiceCount(ACTIVITY_VISIBLE_STEP);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [selectedGroup]);

  useEffect(() => { loadFresh(""); }, [loadFresh]);

  useEffect(() => {
    const t = setTimeout(() => loadFresh(query), 300);
    return () => clearTimeout(t);
  }, [query, loadFresh]);

  const groupServices = selectedGroup
    ? (activityGroups.find(g => g.group === selectedGroup)?.services ?? [])
    : [];
  const isActivityGroupView = type === "activity" && selectedGroup === null;
  const isActivityServiceView = type === "activity" && selectedGroup !== null;

  // Sliced lists for activity virtual scroll
  const visibleGroups = activityGroups.slice(0, visibleGroupCount);
  const visibleServices = groupServices.slice(0, visibleServiceCount);
  const hasMoreGroups = visibleGroupCount < activityGroups.length;
  const hasMoreServices = visibleServiceCount < groupServices.length;

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,23,42,0.45)", backdropFilter: "blur(4px)" }}>
      <div style={{ background: "#fff", borderRadius: 20, width: 480, maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: "0 24px 80px rgba(0,0,0,0.18)", overflow: "hidden" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 18px", borderBottom: "1px solid #F1F5F9", background: meta.bg }}>
          <button
            onClick={isActivityServiceView ? () => setSelectedGroup(null) : onBack}
            style={{ border: "none", background: "rgba(0,0,0,0.06)", cursor: "pointer", color: meta.text, borderRadius: 8, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <ArrowLeft size={15} />
          </button>
          <span style={{ fontSize: 14, fontWeight: 700, color: meta.text, flex: 1 }}>
            {isActivityServiceView ? selectedGroup : `Select ${meta.label}`}
          </span>
          {type === "hotel" && (
            <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: gitFitType === "GIT" ? "#DCFCE7" : "#FEF3C7", color: gitFitType === "GIT" ? "#16A34A" : "#D97706" }}>
              {gitFitType} · {groupSize} PAX{selectedAgentIds && selectedAgentIds.length > 0 ? ` · ${selectedAgentIds.length} Agent${selectedAgentIds.length > 1 ? "s" : ""}` : ""}
            </span>
          )}
          {type === "activity" && isActivityGroupView && !loading && activityGroups.length > 0 && (
            <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, opacity: 0.7 }}>
              {activityGroups.length} group{activityGroups.length !== 1 ? "s" : ""}
            </span>
          )}
          {type === "activity" && isActivityServiceView && groupServices.length > 0 && (
            <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, opacity: 0.7 }}>
              {groupServices.length} service{groupServices.length !== 1 ? "s" : ""}
            </span>
          )}
          <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: meta.text, display: "flex" }}>
            <X size={18} />
          </button>
        </div>

        {/* Search */}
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
          {!loading && type !== "activity" && totalCount > 0 && (
            <div style={{ marginTop: 6, fontSize: 11, color: "#94A3B8", textAlign: "right" }}>
              Showing {items.length} of {totalCount}
            </div>
          )}
          {!loading && type === "activity" && isActivityServiceView && groupServices.length > 0 && (
            <div style={{ marginTop: 6, fontSize: 11, color: "#94A3B8", textAlign: "right" }}>
              Showing {Math.min(visibleServiceCount, groupServices.length)} of {groupServices.length}
            </div>
          )}
        </div>

        {/* Body */}
        <div ref={scrollRef} onScroll={handleScroll} style={{ flex: 1, overflowY: "auto" }}>
          {/* Activity: group list view */}
          {isActivityGroupView && !loading && activityGroups.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>No activity services found</div>
          )}
          {isActivityGroupView && visibleGroups.map(({ group, services }) => (
            <button
              key={group}
              onClick={() => setSelectedGroup(group)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 18px", border: "none", background: "none", cursor: "pointer", borderBottom: "1px solid #F8FAFC", textAlign: "left", transition: "background 0.1s" }}
              onMouseEnter={e => (e.currentTarget.style.background = "#F8FAFC")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{group}</div>
                <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{services.length} service{services.length !== 1 ? "s" : ""}</div>
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: meta.bg, color: meta.text }}>{services.length}</span>
              <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0 }} />
            </button>
          ))}
          {isActivityGroupView && hasMoreGroups && (
            <div style={{ padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 12, color: "#94A3B8" }}>Scroll for more ({activityGroups.length - visibleGroupCount} remaining)</span>
            </div>
          )}

          {/* Activity: service list inside a group */}
          {isActivityServiceView && groupServices.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>No services in this group</div>
          )}
          {isActivityServiceView && visibleServices.map(opt => (
            <button
              key={opt.id}
              onClick={() => onSelect(opt)}
              style={{ width: "100%", display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 18px", border: "none", background: "none", cursor: "pointer", borderBottom: "1px solid #F8FAFC", textAlign: "left", transition: "background 0.1s" }}
              onMouseEnter={e => (e.currentTarget.style.background = "#F8FAFC")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>{opt.label}</div>
                {opt.subtitle && <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{opt.subtitle}</div>}
              </div>
              {opt.badge && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: meta.bg, color: meta.text, flexShrink: 0 }}>{opt.badge}</span>
              )}
              <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0, marginTop: 2 }} />
            </button>
          ))}
          {isActivityServiceView && hasMoreServices && (
            <div style={{ padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 12, color: "#94A3B8" }}>Scroll for more ({groupServices.length - visibleServiceCount} remaining)</span>
            </div>
          )}
          {isActivityServiceView && !hasMoreServices && groupServices.length > ACTIVITY_VISIBLE_STEP && (
            <div style={{ padding: "12px 18px", textAlign: "center", fontSize: 11, color: "#CBD5E1" }}>
              All {groupServices.length} services shown
            </div>
          )}

          {/* Non-activity flat list with infinite scroll */}
          {type !== "activity" && (
            items.length === 0 && !loading ? (
              <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
                {type === "hotel"
                  ? `No hotels found for ${gitFitType} · group size ${groupSize}`
                  : "No results found"}
              </div>
            ) : (
              <>
                {items.map(opt => (
                  <button
                    key={opt.id}
                    onClick={() => onSelect(opt)}
                    style={{ width: "100%", display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 18px", border: "none", background: "none", cursor: "pointer", borderBottom: "1px solid #F8FAFC", textAlign: "left", transition: "background 0.1s" }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#F8FAFC")}
                    onMouseLeave={e => (e.currentTarget.style.background = "none")}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>{opt.label}</div>
                      {opt.subtitle && (
                        <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2, wordBreak: "break-word" }}>{opt.subtitle}</div>
                      )}
                    </div>
                    {opt.badge && (
                      <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: meta.bg, color: meta.text, flexShrink: 0 }}>{opt.badge}</span>
                    )}
                    <ChevronRight size={14} color="#CBD5E1" style={{ flexShrink: 0, marginTop: 2 }} />
                  </button>
                ))}
                {hasMore && (
                  <div style={{ padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    {loadingMore
                      ? <><Loader2 size={14} color="#94A3B8" style={{ animation: "spin 1s linear infinite" }} /><span style={{ fontSize: 12, color: "#94A3B8" }}>Loading more…</span></>
                      : <span style={{ fontSize: 12, color: "#CBD5E1" }}>Scroll for more</span>
                    }
                  </div>
                )}
                {!hasMore && items.length > 0 && totalCount > PAGE_SIZE && (
                  <div style={{ padding: "12px 18px", textAlign: "center", fontSize: 11, color: "#CBD5E1" }}>
                    All {totalCount} results loaded
                  </div>
                )}
              </>
            )
          )}
        </div>
      </div>

    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────
// Editable day title
// ─────────────────────────────────────────────────────────────────────────────
function EditableDayTitle({ title, fallback, onSave }: { title: string | null; fallback: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title ?? "");
  const mirrorRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const commit = () => { onSave(draft.trim() || ""); setEditing(false); };

  // Sync input width to mirror span width
  useEffect(() => {
    if (editing && mirrorRef.current && inputRef.current) {
      const w = mirrorRef.current.offsetWidth;
      inputRef.current.style.width = `${Math.min(Math.max(w + 20, 80), 480)}px`;
    }
  }, [draft, editing]);

  if (editing) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6 }} onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
        {/* Hidden mirror span that measures text width */}
        <span
          ref={mirrorRef}
          aria-hidden
          style={{
            position: "absolute", visibility: "hidden", whiteSpace: "pre",
            fontSize: 14, fontWeight: 700, padding: "3px 8px", pointerEvents: "none",
          }}
        >
          {draft || fallback}
        </span>
        <input
          ref={inputRef}
          autoFocus value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
          style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", border: "1.5px solid #3B82F6", borderRadius: 8, padding: "3px 8px", outline: "none", background: "#fff", minWidth: 80, maxWidth: 480, width: 160, transition: "width 0.1s ease" }}
          placeholder={fallback}
        />
        <button onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); commit(); }} style={{ width: 26, height: 26, borderRadius: 7, background: "#3B82F6", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", flexShrink: 0 }}>
          <Check size={13} />
        </button>
        <button onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setEditing(false); }} style={{ width: 26, height: 26, borderRadius: 7, background: "#F1F5F9", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748B", flexShrink: 0 }}>
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {title || fallback}
      </span>
      <button
        onMouseDown={e => e.stopPropagation()}
        onClick={e => { e.stopPropagation(); setDraft(title ?? ""); setEditing(true); }}
        style={{ background: "none", border: "none", cursor: "pointer", color: "#CBD5E1", padding: "2px 4px", borderRadius: 5, display: "flex", alignItems: "center", flexShrink: 0 }}
        onMouseEnter={e => (e.currentTarget.style.color = "#64748B")}
        onMouseLeave={e => (e.currentTarget.style.color = "#CBD5E1")}
      >
        <Edit3 size={12} />
      </button>
    </div>
  );
}

function RoomAssignmentEditor({
  hotelInventory,
  selectedInventoryName,
  assignedRoomTypes,
  groupSize,
  onUpdate,
}: {
  hotelInventory: HotelInventorySlot[];
  selectedInventoryName: string | null;
  assignedRoomTypes: AssignedRoomType[];
  groupSize: number;
  onUpdate: (
    selectedInventoryName: string | null,
    assignedRoomTypes: AssignedRoomType[]
  ) => void;
}) {
  // ── Determine active inventory slot ───────────────────────────────────────
  const effectiveName =
    selectedInventoryName ?? hotelInventory[0]?.name ?? null;

  const currentSlot =
    hotelInventory.find((s) => s.name === effectiveName) ??
    hotelInventory[0] ??
    null;

  // ── Season state: track selected season name per inventory ────────────────
  const [selectedSeasonName, setSelectedSeasonName] = React.useState<string | null>(
    () => currentSlot?.seasons[0]?.name ?? null
  );

  const currentSeason =
    currentSlot?.seasons.find((s) => s.name === selectedSeasonName) ??
    currentSlot?.seasons[0] ??
    null;

  // ── Room types available from current season ──────────────────────────────
  const availableRoomTypes: ResolvedRoomType[] = currentSeason?.roomTypes ?? [];

  // Track which inventory+season combo we last auto-assigned for,
  // so we fire exactly once per combo change without depending on onUpdate.
  const autoSelectKey = `${effectiveName ?? ""}::${selectedSeasonName ?? ""}`;
  const lastAutoSelectKey = React.useRef<string | null>(null);

  if (
    lastAutoSelectKey.current !== autoSelectKey &&
    availableRoomTypes.length > 0 &&
    assignedRoomTypes.length === 0
  ) {
    lastAutoSelectKey.current = autoSelectKey;
    const filteredRoomTypes = availableRoomTypes.filter(
      (r) => !r.roomTypeName.toLowerCase().includes("extra")
    );
    const effectiveRoomTypes = filteredRoomTypes.length ? filteredRoomTypes : availableRoomTypes;
    const defaultRoom =
      effectiveRoomTypes.find((r) => r.capacity === 2) ??
      effectiveRoomTypes[0];
    if (defaultRoom) {
      const qty = Math.ceil(groupSize / defaultRoom.capacity);
      // Schedule outside render to avoid setState-during-render warning
      Promise.resolve().then(() => {
        onUpdate(effectiveName, [
          {
            roomTypeName: defaultRoom.roomTypeName,
            capacity: defaultRoom.capacity,
            _quantity: qty,
          },
        ]);
      });
    }
  }

  // ── Change inventory ──────────────────────────────────────────────────────
  const selectInventory = (slotName: string) => {
    if (slotName === effectiveName) return; // no-op if already selected
    const slot = hotelInventory.find((s) => s.name === slotName);
    if (!slot) return;
    const firstSeason = slot.seasons[0] ?? null;
    setSelectedSeasonName(firstSeason?.name ?? null);
    onUpdate(slotName, []); // clear rooms; useEffect will auto-assign
  };

  const selectSeason = (seasonName: string) => {
    if (seasonName === selectedSeasonName) return; // no-op if already selected
    setSelectedSeasonName(seasonName);
    onUpdate(effectiveName, []); // clear rooms; useEffect will auto-assign
  };

  // ── Room-type helpers ─────────────────────────────────────────────────────
  const isRoomTypeSelected = (rtName: string) =>
    assignedRoomTypes.some((r) => r.roomTypeName === rtName);

  const getRoomTypeQty = (rtName: string) =>
    assignedRoomTypes.find((r) => r.roomTypeName === rtName)?._quantity ?? 0;

  const toggleRoomType = (rt: ResolvedRoomType) => {
    if (isRoomTypeSelected(rt.roomTypeName)) {
      onUpdate(
        effectiveName,
        assignedRoomTypes.filter((r) => r.roomTypeName !== rt.roomTypeName)
      );
    } else {
      onUpdate(effectiveName, [
        ...assignedRoomTypes,
        {
          roomTypeName: rt.roomTypeName,
          capacity: rt.capacity,
          _quantity: 1,
        },
      ]);
    }
  };

  const updateQty = (rtName: string, delta: number) => {
    const updated = assignedRoomTypes.map((r) =>
      r.roomTypeName === rtName
        ? { ...r, _quantity: Math.max(1, (r._quantity ?? 1) + delta) }
        : r
    );
    onUpdate(effectiveName, updated);
  };

  const totalPaxCovered = assignedRoomTypes.reduce(
    (sum, r) => sum + (r._quantity ?? 1) * (r.capacity || 1),
    0
  );

  // ── Empty state ───────────────────────────────────────────────────────────
  if (hotelInventory.length === 0) {
    return (
      <div
        style={{
          marginTop: 8,
          padding: "10px 12px",
          background: "#F8FAFC",
          borderRadius: 10,
          border: "1px solid #E2E8F0",
        }}
      >
        <div style={{ fontSize: 11, color: "#94A3B8" }}>
          No room inventory configured for this hotel.
        </div>
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────
  const labelStyle: React.CSSProperties = {
    fontSize: 10,
    color: "#64748B",
    fontWeight: 600,
    marginBottom: 5,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
  };

  const chipBtn = (
    key: string,
    active: boolean,
    onClick: () => void,
    label: React.ReactNode,
    sub?: React.ReactNode
  ) => (
    <button
      key={key}
      onClick={onClick}
      style={{
        fontSize: 11,
        fontWeight: active ? 700 : 500,
        padding: "4px 10px",
        borderRadius: 7,
        border: active ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
        background: active ? "#EEF2FF" : "#fff",
        color: active ? "#4F46E5" : "#334155",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 4,
      }}
    >
      {label}
      {sub && (
        <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 2 }}>
          {sub}
        </span>
      )}
    </button>
  );

  return (
    <div
      style={{
        marginTop: 8,
        padding: "10px 12px",
        background: "#F8FAFC",
        borderRadius: 10,
        border: "1px solid #E2E8F0",
      }}
    >
      {/* Header */}
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 10,
        }}
      >
        Room Assignment — {groupSize} PAX
      </div>

      {/* ── Step 1: Inventory Selector ──────────────────────────────────── */}
      <div style={{ marginBottom: 10 }}>
        <div style={labelStyle}>Room Inventory</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {hotelInventory.map((slot) =>
            chipBtn(
              slot.name,
              effectiveName === slot.name,
              () => selectInventory(slot.name),
              slot.name,
              `(${slot.quantity} avail)`
            )
          )}
        </div>
      </div>

      {/* ── Step 2: Season Selector ─────────────────────────────────────── */}
      {currentSlot && (currentSlot.seasons.length > 1 || (currentSlot.seasons[0]?.name && currentSlot.seasons[0].name !== "Default")) && (
        <div style={{ marginBottom: 10 }}>
          <div style={labelStyle}>Season</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {currentSlot.seasons.map((s) => {
              const dateHint =
                s.dateFrom && s.dateTo
                  ? ` ${s.dateFrom.slice(0, 7)} → ${s.dateTo.slice(0, 7)}`
                  : "";
              return chipBtn(
                s.name,
                selectedSeasonName === s.name,
                () => selectSeason(s.name),
                s.name,
                dateHint || undefined
              );
            })}
          </div>
        </div>
      )}

      {/* ── Step 3: Room Types (multi-select) ──────────────────────────── */}
      <div style={{ marginBottom: 8 }}>
        <div style={labelStyle}>Room Types</div>

        {availableRoomTypes.length === 0 ? (
          <div style={{ fontSize: 11, color: "#94A3B8", padding: "6px 0" }}>
            No room types in this season.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {availableRoomTypes.map((rt) => {
              const isSel = isRoomTypeSelected(rt.roomTypeName);
              const qty = getRoomTypeQty(rt.roomTypeName);

              return (
                <div
                  key={rt.roomTypeName}
                  onClick={() => toggleRoomType(rt)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: isSel ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                    background: isSel ? "#EEF2FF" : "#fff",
                    cursor: "pointer",
                  }}
                >
                  {/* Checkbox */}
                  <div
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 3,
                      flexShrink: 0,
                      border: isSel ? "none" : "2px solid #CBD5E1",
                      background: isSel ? "#4F46E5" : "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {isSel && <Check size={9} color="#fff" />}
                  </div>

                  {/* Name + capacity */}
                  <span
                    style={{
                      flex: 1,
                      fontSize: 12,
                      fontWeight: isSel ? 700 : 500,
                      color: isSel ? "#4F46E5" : "#334155",
                    }}
                  >
                    {rt.roomTypeName}
                    <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 4 }}>
                      ({rt.capacity} cap)
                    </span>
                  </span>

                  {/* Qty stepper */}
                  {isSel && (
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 4 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          updateQty(rt.roomTypeName, -1);
                        }}
                        style={{
                          width: 20, height: 20, borderRadius: 4,
                          border: "1px solid #CBD5E1", background: "#fff",
                          cursor: "pointer", fontSize: 14, lineHeight: 1,
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}
                      >
                        −
                      </button>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", minWidth: 16, textAlign: "center" }}>
                        {qty}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          updateQty(rt.roomTypeName, 1);
                        }}
                        style={{
                          width: 20, height: 20, borderRadius: 4,
                          border: "1px solid #CBD5E1", background: "#fff",
                          cursor: "pointer", fontSize: 14, lineHeight: 1,
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}
                      >
                        +
                      </button>
                      <span style={{ fontSize: 11, color: "#64748B", marginLeft: 2 }}>
                        {qty * rt.capacity} pax
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Summary ────────────────────────────────────────────────────── */}
      <div
        style={{
          marginTop: 8,
          paddingTop: 8,
          borderTop: "1px solid #E2E8F0",
          fontSize: 11,
          color: totalPaxCovered >= groupSize ? "#16A34A" : "#F97316",
          fontWeight: 600,
        }}
      >
        {assignedRoomTypes.length > 0
          ? assignedRoomTypes.map((r) => `${r._quantity ?? 1}× ${r.roomTypeName}`).join(" + ")
          : "None selected"}
        {" = "}
        {totalPaxCovered} pax covered
        {totalPaxCovered < groupSize && (
          <span style={{ color: "#EF4444", marginLeft: 4 }}>
            (need {groupSize - totalPaxCovered} more)
          </span>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Vehicle assignment editor
// ─────────────────────────────────────────────────────────────────────────────

function VehicleAssignmentEditor({
  allRates,
  selectedVehicleTypeId,
  vehicleQty,
  groupSize,
  onUpdate,
}: {
  allRates: any[];
  selectedVehicleTypeId: string | null;
  vehicleQty: number;
  groupSize: number;
  onUpdate: (vehicleTypeId: string, vehicleTypeName: string, qty: number) => void;
}) {
  // Build initial multi-selection from existing single selection
  // or auto-compute combo from groupSize
  const [selections, setSelections] = useState<Array<{ vehicleTypeId: string; vehicleTypeName: string; cap: number | null; qty: number }>>(() => {
    if (!allRates.length) return [];

    // If there's already a saved selection, use it
    if (selectedVehicleTypeId) {
      const rate = allRates.find(r => r.vehicleTypeId === selectedVehicleTypeId);
      if (rate) {
        return [{ vehicleTypeId: rate.vehicleTypeId, vehicleTypeName: rate.vehicleTypeName, cap: rate._inventoryCap ?? null, qty: vehicleQty }];
      }
    }

    // Auto-compute greedy combo
    const withCap = allRates.filter(r => r._inventoryCap != null && r._inventoryCap > 0)
      .sort((a, b) => (b._inventoryCap ?? 0) - (a._inventoryCap ?? 0));
    if (!withCap.length) return allRates[0] ? [{ vehicleTypeId: allRates[0].vehicleTypeId, vehicleTypeName: allRates[0].vehicleTypeName, cap: null, qty: 1 }] : [];

    // Find single vehicle that fits
    const fits = withCap.filter(r => (r._inventoryCap ?? 0) >= groupSize);
    if (fits.length) {
      const best = fits[fits.length - 1]; // smallest that fits
      return [{ vehicleTypeId: best.vehicleTypeId, vehicleTypeName: best.vehicleTypeName, cap: best._inventoryCap, qty: 1 }];
    }

    // Greedy multi-vehicle
    let remaining = groupSize;
    const tally = new Map<string, { vehicleTypeId: string; vehicleTypeName: string; cap: number; qty: number }>();
    while (remaining > 0) {
      const candidate = withCap.find(r => (r._inventoryCap ?? 0) <= remaining) ?? withCap[withCap.length - 1];
      const key = candidate.vehicleTypeId;
      if (tally.has(key)) tally.get(key)!.qty++;
      else tally.set(key, { vehicleTypeId: candidate.vehicleTypeId, vehicleTypeName: candidate.vehicleTypeName, cap: candidate._inventoryCap ?? 1, qty: 1 });
      remaining -= candidate._inventoryCap ?? 1;
    }
    return Array.from(tally.values());
  });

  // Sync outward whenever selections change
  useEffect(() => {
    if (!selections.length) return;
    // Primary vehicle = largest cap selected
    const primary = [...selections].sort((a, b) => (b.cap ?? 0) - (a.cap ?? 0))[0];
    onUpdate(primary.vehicleTypeId, primary.vehicleTypeName, primary.qty);
  }, [selections]);

  const totalPaxCovered = selections.reduce((s, v) => s + (v.cap ?? 1) * v.qty, 0);

  const isSelected = (id: string) => selections.some(s => s.vehicleTypeId === id);

  const toggleVehicle = (rate: any) => {
    const id = rate.vehicleTypeId;
    if (isSelected(id)) {
      setSelections(prev => prev.filter(s => s.vehicleTypeId !== id));
    } else {
      const cap = rate._inventoryCap ?? null;
      const suggestedQty = cap ? Math.ceil(groupSize / cap) : 1;
      setSelections(prev => [...prev, {
        vehicleTypeId: id,
        vehicleTypeName: rate.vehicleTypeName,
        cap,
        qty: suggestedQty,
      }]);
    }
  };

  const updateQty = (id: string, delta: number) => {
    setSelections(prev => prev.map(s =>
      s.vehicleTypeId === id ? { ...s, qty: Math.max(1, s.qty + delta) } : s
    ));
  };

  return (
    <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid #E2E8F0" }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>
        Vehicles — {groupSize} PAX
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {allRates.map((rate, ri) => {
          const isSel = isSelected(rate.vehicleTypeId);
          const cap = rate._inventoryCap ?? null;
          const sel = selections.find(s => s.vehicleTypeId === rate.vehicleTypeId);
          const suggestedQty = cap ? Math.ceil(groupSize / cap) : 1;

          return (
            <div
              key={ri}
              onClick={() => toggleVehicle(rate)}
              style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "8px 10px", borderRadius: 8,
                border: isSel ? "1.5px solid #F97316" : "1px solid #E2E8F0",
                background: isSel ? "#FFF7ED" : "#fff",
                cursor: "pointer",
              }}
            >
              {/* Checkbox */}
              <div style={{
                width: 14, height: 14, borderRadius: 3, flexShrink: 0,
                border: isSel ? "none" : "2px solid #CBD5E1",
                background: isSel ? "#F97316" : "none",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {isSel && <Check size={9} color="#fff" />}
              </div>

              {/* Name + cap */}
              <span style={{ flex: 1, fontSize: 12, fontWeight: isSel ? 700 : 500, color: isSel ? "#EA580C" : "#334155" }}>
                {rate.vehicleTypeName ?? "Vehicle"}
                {cap && <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 4 }}>({cap} cap)</span>}
              </span>

              {/* Suggested qty hint when not selected */}
              {!isSel && cap && (
                <span style={{ fontSize: 11, color: "#CBD5E1" }}>{suggestedQty} needed</span>
              )}

              {/* Qty stepper when selected */}
              {isSel && sel && (
                <div
                  style={{ display: "flex", alignItems: "center", gap: 5 }}
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    onClick={e => { e.stopPropagation(); updateQty(rate.vehicleTypeId, -1); }}
                    style={{ width: 20, height: 20, borderRadius: 4, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}
                  >−</button>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#EA580C", minWidth: 16, textAlign: "center" }}>{sel.qty}</span>
                  <button
                    onClick={e => { e.stopPropagation(); updateQty(rate.vehicleTypeId, 1); }}
                    style={{ width: 20, height: 20, borderRadius: 4, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}
                  >+</button>
                  {cap && (
                    <span style={{ fontSize: 11, color: "#94A3B8" }}>= {sel.qty * cap} pax</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Summary */}
      <div style={{
        marginTop: 8, paddingTop: 8, borderTop: "1px solid #E2E8F0",
        fontSize: 11, fontWeight: 600,
        color: totalPaxCovered >= groupSize ? "#16A34A" : "#F97316",
      }}>
        {selections.length > 0
          ? selections.map(s => `${s.qty}× ${s.vehicleTypeName}`).join(" + ")
          : "None selected"}
        {" — "}{totalPaxCovered} pax covered
        {totalPaxCovered < groupSize && (
          <span style={{ color: "#EF4444", marginLeft: 4 }}>
            (need {groupSize - totalPaxCovered} more)
          </span>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Guide assignment editor — Fix 2
// Shows role name with min/max capacity from matched inventory guide role.
// Filters out guides whose minCapacity > groupSize (done at add time).
// Qty controls with pax coverage math.
// ─────────────────────────────────────────────────────────────────────────────

function GuideAssignmentEditor({
  guideQty,
  roleName,
  guideRole,
  groupSize,
  onUpdateQty,
}: {
  guideQty: number;
  roleName: string | null;
  guideRole: any | null;
  groupSize: number;
  onUpdateQty: (qty: number) => void;
}) {
  const minCap: number | null = guideRole?.minCapacity ?? null;
  const maxCap: number | null = guideRole?.maxCapacity ?? null;
  const totalPax = maxCap ? guideQty * maxCap : null;
  const neededGuides = maxCap ? Math.ceil(groupSize / maxCap) : null;

  return (
    <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid #E2E8F0" }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>
        Guide — {groupSize} PAX
      </div>

      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: "#334155", marginBottom: 4 }}>
          Role: <strong>{roleName ?? "—"}</strong>
        </div>
        <div style={{ fontSize: 11, color: "#94A3B8" }}>
          Capacity: min {minCap ?? "—"} · max {maxCap ?? "—"}
          {minCap != null && groupSize < minCap && (
            <span style={{ color: "#EF4444", marginLeft: 6, fontWeight: 600 }}>
              ⚠ Min cap ({minCap}) exceeds group size
            </span>
          )}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 11, color: "#64748B" }}>Guides needed:</span>
        <button
          onClick={() => onUpdateQty(Math.max(1, guideQty - 1))}
          style={{ width: 22, height: 22, borderRadius: 5, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >−</button>
        <span style={{ fontWeight: 700, color: "#16A34A", minWidth: 20, textAlign: "center" }}>{guideQty}</span>
        <button
          onClick={() => onUpdateQty(guideQty + 1)}
          style={{ width: 22, height: 22, borderRadius: 5, border: "1px solid #E2E8F0", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
        >+</button>
        {maxCap && (
          <span style={{ fontSize: 11, color: "#94A3B8" }}>
            × {maxCap} max cap = {guideQty * maxCap} pax
          </span>
        )}
      </div>

      {maxCap && totalPax !== null && totalPax < groupSize && (
        <div style={{ marginTop: 6, fontSize: 11, color: "#F97316", fontWeight: 600 }}>
          Need {neededGuides} guide{neededGuides !== 1 ? "s" : ""} to cover {groupSize} PAX
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Day item row
// ─────────────────────────────────────────────────────────────────────────────

interface LocalDayItem {
  id: string;
  type: AddItemType;
  name: string;
  summary: string;
  selectionData: any;
}

function DayItemRow({
  item,
  groupSize,
  onDelete,
  onUpdateSelection,
  dragState,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: {
  item: LocalDayItem;
  groupSize: number;
  onDelete: () => void;
  onUpdateSelection: (updated: any) => void;
  dragState: { draggingId: string | null };
  onDragStart: (itemId: string) => void;
  onDragEnter: (itemId: string) => void;
  onDragEnd: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = TYPE_META[item.type];
  const sel = item.selectionData;
  const hasSubEditor = item.type === "hotel" || item.type === "transport" || item.type === "guide";
  const isDraggingThis = dragState.draggingId === item.id;

  return (
    <div
      draggable
      onDragStart={e => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.id);
        onDragStart(item.id);
      }}
      onDragEnd={e => {
        e.stopPropagation();
        onDragEnd();
      }}
      onDragEnter={e => {
        e.preventDefault();
        e.stopPropagation();
        if (dragState.draggingId && dragState.draggingId !== item.id) {
          onDragEnter(item.id);
        }
      }}
      onDragOver={e => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        border: `1px solid ${isDraggingThis ? meta.accent : "#F1F5F9"}`,
        borderRadius: 12,
        background: isDraggingThis ? meta.bg : "#fff",
        overflow: "hidden",
        opacity: isDraggingThis ? 0.5 : 1,
        transition: "opacity 0.15s, border 0.15s, background 0.15s",
        cursor: "grab",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", cursor: hasSubEditor ? "pointer" : "default" }}
        onClick={() => hasSubEditor && setExpanded(v => !v)}
      >
        {/* Drag handle dots */}
        <div
          style={{ color: "#CBD5E1", display: "flex", flexDirection: "column", gap: 3, flexShrink: 0, padding: "4px 3px", borderRadius: 4 }}
          onMouseEnter={e => (e.currentTarget.style.color = "#64748B")}
          onMouseLeave={e => (e.currentTarget.style.color = "#CBD5E1")}
        >
          {[0, 1, 2].map(i => (
            <div key={i} style={{ display: "flex", gap: 3 }}>
              <div style={{ width: 3, height: 3, borderRadius: "50%", background: "currentColor" }} />
              <div style={{ width: 3, height: 3, borderRadius: "50%", background: "currentColor" }} />
            </div>
          ))}
        </div>

        {/* Type dot */}
        <div style={{ width: 8, height: 8, borderRadius: "50%", background: meta.accent, flexShrink: 0 }} />

        {/* Name + summary */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13, color: "#0F172A" }}>{item.name}</div>
          {item.summary && <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 1 }}>{item.summary}</div>}
        </div>

        {/* Type badge */}
        <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, background: meta.bg, padding: "2px 7px", borderRadius: 6, flexShrink: 0 }}>
          {meta.label}
        </span>

        {/* Delete */}
        <button
          onClick={e => { e.stopPropagation(); onDelete(); }}
          style={{ background: "none", border: "none", cursor: "pointer", color: "#CBD5E1", padding: 4, borderRadius: 6, display: "flex" }}
          onMouseEnter={e => (e.currentTarget.style.color = "#EF4444")}
          onMouseLeave={e => (e.currentTarget.style.color = "#CBD5E1")}
        >
          <Trash2 size={13} />
        </button>

        {/* Expand chevron */}
        {hasSubEditor && (
          <div style={{ color: "#CBD5E1", transition: "transform 0.2s", transform: expanded ? "rotate(180deg)" : "none" }}>
            <ChevronDown size={14} />
          </div>
        )}
      </div>

      {/* Sub-editors */}
      {expanded && hasSubEditor && (
        <div style={{ padding: "0 14px 12px" }}>
          {item.type === "hotel" && (
            <RoomAssignmentEditor
              hotelInventory={
                sel.hotelInventory && sel.hotelInventory.length > 0
                  ? sel.hotelInventory
                  : (sel.rooms && sel.rooms.length > 0
                      ? [{ name: "Rooms", quantity: 1, roomTypes: sel.rooms }]
                      : [])
              }
              selectedInventoryName={sel.selectedInventoryName ?? null}
              assignedRoomTypes={sel._assignedRoomTypes ?? sel._assignedRooms ?? []}
              groupSize={groupSize}
              onUpdate={(newInventoryName, newAssignedRoomTypes) =>
                onUpdateSelection({
                  ...sel,
                  selectedInventoryName: newInventoryName,
                  _assignedRoomTypes: newAssignedRoomTypes,
                  _assignedRooms: newAssignedRoomTypes,
                })
              }
            />
          )}
          {item.type === "transport" && (
            <VehicleAssignmentEditor
              allRates={sel.allVehicleRates ?? []}
              selectedVehicleTypeId={sel.vehicleTypeId ?? null}
              vehicleQty={sel._vehicleQty ?? 1}
              groupSize={groupSize}
              onUpdate={(vtId, vtName, qty) => onUpdateSelection({
                ...sel,
                vehicleTypeId: vtId,
                vehicleTypeName: vtName,
                _vehicleQty: qty,
              })}
            />
          )}
          {item.type === "guide" && (
            <GuideAssignmentEditor
              guideQty={sel._guideQty ?? 1}
              roleName={sel.roleName ?? null}
              guideRole={sel._guideRole ?? null}
              groupSize={groupSize}
              onUpdateQty={qty => onUpdateSelection({ ...sel, _guideQty: qty })}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Day accordion
// ─────────────────────────────────────────────────────────────────────────────

function DayAccordion({
  day, itinerary, isOpen, isActive, onToggle, onActivate, onUpdateDay,
  onReorderDay, vehicleTypes, guideRoles, gitFitType, inventoryRoomTypes,
  dragDayRef, dayWrapRef: externalDayWrapRef, nprPerUsd
}: {
  day: ItineraryDay;
  itinerary: Itinerary;
  isOpen: boolean;
  isActive: boolean;
  onToggle: () => void;
  onActivate: () => void;
  onUpdateDay: (d: ItineraryDay) => void;
  onReorderDay: (from: number, to: number) => void;
  vehicleTypes: any[];
  guideRoles: any[];
  gitFitType: "GIT" | "FIT";
  inventoryRoomTypes: InventoryRoomType[];
  dragDayRef: React.MutableRefObject<number | null>;
  dayWrapRef: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
  nprPerUsd: number;
}) {
  const { bg, accent } = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
  const [localItems, setLocalItems] = useState<LocalDayItem[]>([]);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [addingType, setAddingType] = useState<AddItemType | null>(null);
  const [isDayDragOver, setIsDayDragOver] = useState(false);
  const internalWrapRef = useRef<HTMLDivElement>(null);
  const dayHandleRef = useRef<HTMLDivElement>(null);
  const skipNextRebuild = useRef(false);
  const groupSize = itinerary.groupSize;

  // Item drag state
  const [itemDragState, setItemDragState] = useState<{ draggingId: string | null }>({ draggingId: null });
  const itemDragOrder = useRef<LocalDayItem[]>([]);

  // Build local items from day data, applying persisted _itemOrder if present
  useEffect(() => {
    if (skipNextRebuild.current) { skipNextRebuild.current = false; return; }

    const items: LocalDayItem[] = [];

    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      const assigned: AssignedRoomType[] = (h as any)._assignedRoomTypes ?? (h as any)._assignedRooms ?? [];
      const summary = assigned.length > 0
        ? assigned.map(r => `${r._quantity ?? 1}× ${r.roomTypeName} (cap ${r.capacity ?? "?"})`).join(", ")
        : "No rooms assigned";
      items.push({ id: `h-${h.vendorId}`, type: "hotel", name: h.vendorName, summary, selectionData: h });
    }
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId) continue;
      const qty = (t as any)._vehicleQty ?? 1;
      const vName = t.vehicleTypeName ?? "Vehicle";
      items.push({ id: `t-${t.vendorId}`, type: "transport", name: t.vendorName, summary: `${qty}× ${vName}`, selectionData: t });
    }
    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId) continue;
      items.push({ id: `a-${a.vendorId}`, type: "airline", name: a.vendorName, summary: a.sectorName ?? "Flight", selectionData: a });
    }
    for (const g of day.guideSelections ?? []) {
      if (!g.serviceId) continue;
      const qty = (g as any)._guideQty ?? 1;
      items.push({ id: `g-${g.serviceId}`, type: "guide", name: g.serviceName, summary: `${qty}× ${g.roleName ?? "Guide"}`, selectionData: g });
    }
    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId) continue;
      items.push({ id: `p-${p.serviceId}`, type: "permit", name: p.serviceName, summary: p.permitName ?? "Permit", selectionData: p });
    }
    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId) continue;
      const desc = (ac as any).description;
      items.push({ id: `ac-${ac.activityId}`, type: "activity", name: ac.activityName ?? "Activity", summary: desc ?? "Activity", selectionData: ac });
    }

    // Apply persisted drag-drop order if present — Fix 3
    const savedOrder: string[] | null | undefined = (day as any)._itemOrder;
    let orderedItems = items;
    if (savedOrder && savedOrder.length > 0) {
      const orderMap = new Map(savedOrder.map((id: string, idx: number) => [id, idx]));
      orderedItems = [...items].sort((a, b) => {
        const ai = orderMap.has(a.id) ? orderMap.get(a.id)! : 9999;
        const bi = orderMap.has(b.id) ? orderMap.get(b.id)! : 9999;
        return ai - bi;
      });
    }

    setLocalItems(orderedItems);
    itemDragOrder.current = orderedItems;
  }, [day]);

  // Drag handle for day-level reorder
  useEffect(() => {
    const handle = dayHandleRef.current;
    const wrap = internalWrapRef.current;
    if (!handle || !wrap) return;
    const onDown = () => { wrap.draggable = true; };
    const onUp = () => { wrap.draggable = false; };
    handle.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    return () => { handle.removeEventListener("mousedown", onDown); window.removeEventListener("mouseup", onUp); };
  }, []);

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
    // Remove this item from _itemOrder too
    const prevOrder: string[] = (day as any)._itemOrder ?? [];
    (updated as any)._itemOrder = prevOrder.filter(id => id !== itemId);
    onUpdateDay(updated);
  };

  const handleUpdateSelection = (item: LocalDayItem, updated: any) => {
    let updatedDay = { ...day };

    if (item.type === "hotel") {
      const merged = { ...item.selectionData, ...updated };
      merged._nprPerUsd = nprPerUsd;
      merged._pricing = buildHotelPricing(merged, nprPerUsd);
      updatedDay.hotelSelections = (day.hotelSelections ?? []).map(h =>
        h.vendorId === item.selectionData.vendorId ? merged : h
      );
    } else if (item.type === "transport") {
      const merged = { ...item.selectionData, ...updated };
      const _rates: any[] = merged.allVehicleRates ?? [];
      
      // Build combined pricing from ALL selected vehicles (multi-select support)
      // Find the rate matching the primary vehicleTypeId
      const _rate = _rates.find((r: any) => r.vehicleTypeId === merged.vehicleTypeId) ?? _rates[0];
      
      // Total price = sum of all selected vehicle rates × their quantities
      // Store a synthetic allRates snapshot with effective prices so ResolvePricing picks them up
      const totalVehicleUsd = _rates.reduce((sum: number, r: any) => {
        const isSelected = merged.vehicleTypeId === r.vehicleTypeId;
        if (!isSelected) return sum;
        return sum + (r.reservationTotalUsd ?? r.totalUsd ?? 0);
      }, 0);

      merged._pricing = {
        type: "transport",
        pricePerVehicle: _rate?.reservationTotalUsd ?? _rate?.totalUsd ?? 0,
        vehicleCap: _rate?._inventoryCap ?? null,
        isReserved: merged.isReserved ?? false,
        agentPricePerVehicle: _rate?.agentTotalUsd != null ? Number(_rate.agentTotalUsd) : null,
        allRates: _rates,
      };
      updatedDay.transportSelections = (day.transportSelections ?? []).map(t =>
        t.vendorId === item.selectionData.vendorId ? merged : t
      );
    } else if (item.type === "guide") {
      const merged = { ...item.selectionData, ...updated };
      if (merged._pricing) {
        merged._pricing = {
          ...merged._pricing,
          maxCapacity: merged._guideRole?.maxCapacity ?? null,
        };
      }
      updatedDay.guideSelections = (day.guideSelections ?? []).map(g =>
        g.serviceId === item.selectionData.serviceId ? merged : g
      );
    }

    onUpdateDay(updatedDay);
  };

  // ── Item drag handlers ────────────────────────────────────────────────────

  const handleItemDragStart = useCallback((itemId: string) => {
    setItemDragState({ draggingId: itemId });
    itemDragOrder.current = [...localItems];
  }, [localItems]);

  const handleItemDragEnter = useCallback((targetId: string) => {
    const fromId = itemDragState.draggingId;
    if (!fromId || fromId === targetId) return;

    setLocalItems(prev => {
      const arr = [...prev];
      const fi = arr.findIndex(x => x.id === fromId);
      const ti = arr.findIndex(x => x.id === targetId);
      if (fi < 0 || ti < 0) return prev;
      const [moved] = arr.splice(fi, 1);
      arr.splice(ti, 0, moved);
      itemDragOrder.current = arr;
      return arr;
    });
  }, [itemDragState.draggingId]);

  // Fix 3: persist the new order to parent so it survives re-renders and page refresh
  const handleItemDragEnd = useCallback(() => {
    setItemDragState({ draggingId: null });
    const newOrder = itemDragOrder.current.map(item => item.id);
    // skipNextRebuild prevents the useEffect from overwriting localItems
    // with the old order before the parent re-renders with the new _itemOrder
    skipNextRebuild.current = true;
    onUpdateDay({ ...day, _itemOrder: newOrder } as any);
  }, [day, onUpdateDay]);

  const handleItemSelected = async (opt: SelectOption) => {
    setAddingType(null);
    let updated = { ...day };

    if (addingType === "hotel") {
      try {
        const vRes = await apiClient.get<any>(`/vendors/${opt.id}`);
        const v = vRes.data;

        // Build all resolved room types (flat list, backward-compat)
        const resolvedRoomTypes: ResolvedRoomType[] = (v.roomTypeRates ?? []).map((r: any) => ({
          roomTypeName: r.roomTypeName,
          capacity: resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes),
          nettPayable: r.nettPayable ?? {},
          fit: r.fit ?? {},
          git: r.git ?? {},
        }));

        const seasonMap = new Map<string, { dateFrom?: string; dateTo?: string; roomTypes: ResolvedRoomType[] }>();

        for (const r of (v.roomTypeRates ?? [])) {
          const roomCap = resolveRoomCapacity(r.roomTypeName, inventoryRoomTypes);
          const hasSeasonsData = Array.isArray(r.seasons) && r.seasons.length > 0;

          if (hasSeasonsData) {
            for (const season of r.seasons) {
              const sName: string = season.name ?? "Default";
              if (!seasonMap.has(sName)) {
                seasonMap.set(sName, {
                  dateFrom: season.dateFrom,
                  dateTo: season.dateTo,
                  roomTypes: [],
                });
              }
              const sEntry = seasonMap.get(sName)!;
              // Each key in season.nettPayable is a room-type tier (e.g. "Single", "Double")
              for (const tierName of Object.keys(season.nettPayable ?? {})) {
                const tierCap = inferCapacityFromTierName(tierName, roomCap);
                if (!sEntry.roomTypes.some(existing => existing.roomTypeName === tierName)) {
                  sEntry.roomTypes.push({
                    roomTypeName: tierName,
                    capacity: tierCap,
                    nettPayable: { [tierName]: Number(season.nettPayable?.[tierName] ?? 0) },
                    fit: { [tierName]: Number(season.fit?.[tierName] ?? 0) },
                    git: { [tierName]: Number(season.git?.[tierName] ?? 0) },
                  });
                }
              }
            }
          } else {
            const sName = "Default";
            if (!seasonMap.has(sName)) {
              seasonMap.set(sName, { roomTypes: [] });
            }
            const sEntry = seasonMap.get(sName)!;
            for (const tierName of Object.keys(r.nettPayable ?? {})) {
              const tierCap = inferCapacityFromTierName(tierName, roomCap);
              if (!sEntry.roomTypes.some(existing => existing.roomTypeName === tierName)) {
                sEntry.roomTypes.push({
                  roomTypeName: tierName,
                  capacity: tierCap,
                  nettPayable: { [tierName]: Number(r.nettPayable?.[tierName] ?? 0) },
                  fit: { [tierName]: Number(r.fit?.[tierName] ?? 0) },
                  git: { [tierName]: Number(r.git?.[tierName] ?? 0) },
                });
              }
            }
          }
        }

        const seasons: HotelSeasonSlot[] = Array.from(seasonMap.entries()).map(([name, val]) => ({
          name,
          dateFrom: val.dateFrom,
          dateTo: val.dateTo,
          roomTypes: val.roomTypes,
        }));

        // If no seasons at all, fall back using flat resolvedRoomTypes
        const fallbackSeasons: HotelSeasonSlot[] = seasons.length > 0
          ? seasons
          : resolvedRoomTypes.length > 0
            ? [{
                name: "Default",
                roomTypes: resolvedRoomTypes.flatMap(rt =>
                  Object.keys(rt.nettPayable).map(tier => ({
                    roomTypeName: tier,
                    capacity: inferCapacityFromTierName(tier, rt.capacity),
                    nettPayable: { [tier]: Number(rt.nettPayable[tier] ?? 0) },
                    fit: { [tier]: Number(rt.fit[tier] ?? 0) },
                    git: { [tier]: Number(rt.git[tier] ?? 0) },
                  }))
                ),
              }]
            : [];

        // Build hotel inventory slots
        const hotelRoomsList: Array<{ name: string; quantity: number }> = v.hotelRooms ?? [];
        const hotelInventory: HotelInventorySlot[] = hotelRoomsList.length > 0
          ? hotelRoomsList.map(slot => ({
              name: slot.name,
              quantity: slot.quantity,
              seasons: fallbackSeasons,
              roomTypes: resolvedRoomTypes,
            }))
          : resolvedRoomTypes.length > 0 || fallbackSeasons.length > 0
            ? [{ name: "Standard", quantity: 1, seasons: fallbackSeasons, roomTypes: resolvedRoomTypes }]
            : [];

        const selectedInventoryName = hotelInventory[0]?.name ?? null;

        // Auto-assign: first inventory, first season, capacity-2 room types
        const firstSeasonRoomTypes = hotelInventory[0]?.seasons[0]?.roomTypes ?? resolvedRoomTypes;
        const autoRooms = autoAssignRooms(firstSeasonRoomTypes, groupSize);

        // Backward-compat flat rooms list (for PricingUtils etc.)
        const flatRooms = resolvedRoomTypes.map(rt => ({
          roomTypeName: rt.roomTypeName,
          capacity: rt.capacity,
          nettPayable: 0,
          fitPrice: 0,
          gitPrice: 0,
        }));

        const hotelSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          rooms: flatRooms,
          hotelInventory,
          selectedInventoryName,
          _assignedRoomTypes: autoRooms,
          _assignedRooms: autoRooms,
          currency: "USD",
          agentId: null,
          agentName: null,
          // Store full agentPricing from vendor so PricingUtils can pick the right markup
          agentPricing: v.agentPricing ?? null,
          vendorCurrency: v.currency ?? "NPR",
        };
        hotelSel._nprPerUsd = nprPerUsd;
        hotelSel._pricing = buildHotelPricing(hotelSel, nprPerUsd);
        updated.hotelSelections = [...(day.hotelSelections ?? []), hotelSel];
      } catch {
        updated.hotelSelections = [...(day.hotelSelections ?? []), {
          vendorId: opt.id, vendorName: opt.label, rooms: [],
          hotelInventory: [], selectedInventoryName: null,
          _assignedRoomTypes: [], _assignedRooms: [],
          currency: "USD", agentId: null, agentName: null,
          _pricing: { type: "hotel", roomPrices: {} },
        } as any];
      }
    }

    if (addingType === "transport") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rates = (res.data.transportVendorRates ?? []).map((rate: any) => {
          const invType = vehicleTypes.find(v =>
            v.id === rate.vehicleTypeId ||
            v.name?.toLowerCase() === rate.vehicleTypeName?.toLowerCase()
          );
          return { ...rate, _inventoryCap: invType?.maxCapacity ?? null };
        });

        const closestInvType = findClosestVehicle(
          rates.map((r: any) => ({ ...r, maxCapacity: r._inventoryCap })).filter((r: any) => r.maxCapacity),
          groupSize
        );
        const bestRate = closestInvType
          ? rates.find((r: any) => r._inventoryCap === closestInvType.maxCapacity) ?? rates[0]
          : rates[0];

        const cap = bestRate?._inventoryCap ?? null;
        const qty = cap ? calcVehicleQty(cap, groupSize) : 1;

        const transportSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          vehicleTypeId: bestRate?.vehicleTypeId ?? null,
          vehicleTypeName: bestRate?.vehicleTypeName ?? null,
          totalPrice: 0,
          isReserved: false,
          currency: "USD",
          allVehicleRates: rates,
          _vehicleQty: qty,
          _vehicleCap: cap,
          // Store agentPricing from the service so agent markup resolves at cost-calc time
          agentPricing: res.data?.agentPricing ?? null,
        };
        transportSel._pricing = buildSelectionPricing("transport", transportSel, res.data);
        updated.transportSelections = [...(day.transportSelections ?? []), transportSel];
      } catch {
        updated.transportSelections = [...(day.transportSelections ?? []), {
          vendorId: opt.id, vendorName: opt.label, totalPrice: 0, isReserved: false,
          currency: "USD", _vehicleQty: 1,
          _pricing: { type: "transport", pricePerVehicle: 0, vehicleCap: null, isReserved: false, agentPricePerVehicle: null },
        } as any];
      }
    }

    if (addingType === "airline") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const sector = res.data.airlineV2?.sectors?.[0];
        const airlineSel: any = {
          vendorId: opt.id,
          vendorName: opt.label,
          sectorId: sector?.inventorySectorId ?? sector?.id,
          sectorName: sector?.sectorName ?? null,
          sellingPrice: 0,
          currency: "USD",
        };
        airlineSel._pricing = buildSelectionPricing("airline", airlineSel, res.data);
        updated.airlineSelections = [...(day.airlineSelections ?? []), airlineSel];
      } catch {
        updated.airlineSelections = [...(day.airlineSelections ?? []), {
          vendorId: opt.id, vendorName: opt.label, sellingPrice: 0, currency: "USD",
          _pricing: { type: "airline", pricePerPerson: 0 },
        }];
      }
    }

    if (addingType === "guide") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rate = res.data.guideStaffRates?.[0];
        const roleName: string | null = rate?.roleName ?? null;

        // Match guide role from inventory by name (or roleId as fallback)
        const matchedRole = guideRoles.find(r =>
          (roleName && r.name?.toLowerCase() === roleName.toLowerCase()) ||
          (rate?.roleId && r.id === rate.roleId)
        ) ?? null;

        // Fix 2: filter out guide if role's minCapacity > groupSize
        // (this guide is designed for larger groups — not suitable)
        if (matchedRole && matchedRole.minCapacity != null && matchedRole.minCapacity > groupSize) {
          // Guide is not suitable for this group size — silently skip
          return;
        }

        // Calculate quantity: ceil(groupSize / role.maxCapacity)
        const qty = matchedRole ? calcGuideQty(matchedRole, groupSize) : 1;

        const guideSel: any = {
          serviceId: opt.id,
          serviceName: opt.label,
          roleId: rate?.roleId ?? null,
          roleName,
          paymentPerDay: 0,
          totalPrice: 0,
          currency: "USD",
          _guideQty: qty,
          _guideRole: matchedRole,
        };
        guideSel._pricing = buildSelectionPricing("guide", guideSel, res.data);
        (guideSel._pricing as any).maxCapacity = matchedRole?.maxCapacity ?? null;
        updated.guideSelections = [...(day.guideSelections ?? []), guideSel];
      } catch {
        updated.guideSelections = [...(day.guideSelections ?? []), {
          serviceId: opt.id, serviceName: opt.label, paymentPerDay: 0, totalPrice: 0,
          currency: "USD", _guideQty: 1,
          _pricing: { type: "guide", pricePerGuide: 0, maxCapacity: null },
        } as any];
      }
    }

    if (addingType === "permit") {
      try {
        const res = await apiClient.get<any>(`/services/${opt.id}`);
        const rate = res.data.permitRates?.[0];
        const permitSel: any = {
          serviceId: opt.id,
          serviceName: opt.label,
          permitName: rate?.name ?? null,
          totalNpr: 0,
          totalUsd: 0,
        };
        permitSel._pricing = buildSelectionPricing("permit", permitSel, res.data);
        updated.permitSelections = [...(day.permitSelections ?? []), permitSel];
      } catch {
        updated.permitSelections = [...(day.permitSelections ?? []), {
          serviceId: opt.id, serviceName: opt.label, totalNpr: 0, totalUsd: 0,
          _pricing: { type: "permit", pricePerPerson: 0 },
        }];
      }
    }

    if (addingType === "activity") {
      const svc = opt.raw;
      // opt is a service with serviceActivities — store the service reference
      const actSel: any = {
        activityId: opt.id,
        activityName: opt.label,
        description: svc?.serviceActivities?.[0]?.description ?? null,
        currency: "USD",
      };
      actSel._pricing = buildSelectionPricing("activity", actSel, svc);
      updated.activitySelections = [...(day.activitySelections ?? []), actSel];
    }

    onUpdateDay(updated);
  };

  return (
    <>
      <div
        ref={el => {
          (internalWrapRef as any).current = el;
          externalDayWrapRef.current[day.dayNumber] = el;
        }}
        draggable={false}
        onDragStart={e => {
          if (dragDayRef.current === null) { e.preventDefault(); e.stopPropagation(); return; }
          e.stopPropagation();
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(day.dayNumber));
        }}
        onDragEnd={() => {
          dragDayRef.current = null;
          if (internalWrapRef.current) internalWrapRef.current.draggable = false;
          setIsDayDragOver(false);
        }}
        onDragOver={e => {
          if (itemDragState.draggingId !== null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setIsDayDragOver(true);
        }}
        onDragLeave={() => setIsDayDragOver(false)}
        onDrop={e => {
          e.preventDefault();
          setIsDayDragOver(false);
          if (itemDragState.draggingId !== null) return;
          if (dragDayRef.current !== null && dragDayRef.current !== day.dayNumber) {
            onReorderDay(dragDayRef.current, day.dayNumber);
          }
          dragDayRef.current = null;
          if (internalWrapRef.current) internalWrapRef.current.draggable = false;
        }}
        style={{
          border: isDayDragOver ? `2px dashed ${accent}` : isActive ? `1.5px solid ${accent}` : "1.5px solid #F1F5F9",
          borderRadius: 16, overflow: "hidden",
          background: isDayDragOver ? bg : "#fff",
          boxShadow: isActive && !isDayDragOver ? `0 0 0 4px ${accent}18` : "none",
          transition: "all 0.2s",
        }}
      >
        {/* Header */}
        <div
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", cursor: "pointer", background: isOpen ? bg : "#FAFAFA", userSelect: "none" }}
          onClick={() => { onToggle(); onActivate(); }}
        >
          <div
            ref={dayHandleRef}
            onMouseDown={e => {
              e.stopPropagation();
              dragDayRef.current = day.dayNumber;
              if (internalWrapRef.current) internalWrapRef.current.draggable = true;
            }}
            onClick={e => e.stopPropagation()}
            style={{ color: "#CBD5E1", display: "flex", flexDirection: "column", gap: 3, flexShrink: 0, cursor: "grab", padding: "4px 3px", borderRadius: 4 }}
            onMouseEnter={e => (e.currentTarget.style.color = "#64748B")}
            onMouseLeave={e => (e.currentTarget.style.color = "#CBD5E1")}
          >
            {[0, 1, 2].map(i => (
              <div key={i} style={{ display: "flex", gap: 3 }}>
                <div style={{ width: 3, height: 3, borderRadius: "50%", background: "currentColor" }} />
                <div style={{ width: 3, height: 3, borderRadius: "50%", background: "currentColor" }} />
              </div>
            ))}
          </div>

          <div style={{ width: 42, height: 42, borderRadius: 12, background: accent, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0, lineHeight: 1 }}>
            <span style={{ fontSize: 16, fontWeight: 800 }}>{day.dayNumber}</span>
            <span style={{ fontSize: 9, opacity: 0.85 }}>DAY</span>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <EditableDayTitle
              title={day.title ?? null}
              fallback={`Day ${day.dayNumber}`}
              onSave={v => onUpdateDay({ ...day, title: v || null })}
            />
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
              {localItems.length} item{localItems.length !== 1 ? "s" : ""}
            </div>
          </div>

          <div style={{ color: "#94A3B8", transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>
            <ChevronDown size={16} />
          </div>
        </div>

        {/* Items */}
        {isOpen && (
          <div style={{ padding: "12px 16px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
            {localItems.length === 0 && (
              <div style={{ textAlign: "center", padding: "16px 0", color: "#CBD5E1", fontSize: 13 }}>No items yet. Add one below.</div>
            )}

            {localItems.map(item => (
              <DayItemRow
                key={item.id}
                item={item}
                groupSize={groupSize}
                onDelete={() => handleDeleteItem(item.id)}
                onUpdateSelection={updated => handleUpdateSelection(item, updated)}
                dragState={itemDragState}
                onDragStart={handleItemDragStart}
                onDragEnter={handleItemDragEnter}
                onDragEnd={handleItemDragEnd}
              />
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
      {addingType && (
        <ItemSearchModal
          type={addingType}
          onSelect={handleItemSelected}
          onBack={() => { setAddingType(null); setShowTypePicker(true); }}
          onClose={() => setAddingType(null)}
          gitFitType={gitFitType}
          hasAgent={itinerary.hasAgentPricing}
          groupSize={groupSize}
          inventoryRoomTypes={inventoryRoomTypes}
          selectedAgentIds={itinerary.selectedAgentIds ?? []}
        />
      )}
    </>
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
  { id: "overview"       as SectionKey, label: "Overview",       icon: Globe      },
  { id: "itinerary"      as SectionKey, label: "Itinerary",      icon: LayoutList },
  { id: "client-preview" as SectionKey, label: "Client View",    icon: Share2     },
  { id: "office-preview" as SectionKey, label: "Office Sheet",   icon: BarChart2  },
];

// ── Overview field wrapper ────────────────────────────────────────────────────

function OverviewField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{
      background: "#fff",
      borderRadius: 14,
      padding: "14px 16px",
      border: "1px solid #F1F5F9",
    }}>
      <div style={{
        fontSize: 11,
        fontWeight: 700,
        color: "#94A3B8",
        textTransform: "uppercase",
        letterSpacing: "0.06em",
        marginBottom: 8,
      }}>
        {label}
      </div>
      {children}
    </div>
  );
}

// ── Shared input / stepper styles ─────────────────────────────────────────────

const fieldInputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  borderRadius: 8,
  border: "1.5px solid #E2E8F0",
  fontSize: 13,
  color: "#0F172A",
  outline: "none",
  background: "#F8FAFC",
  boxSizing: "border-box",
  transition: "border-color 0.15s",
};

const stepperStyle = {
  wrap: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  } as React.CSSProperties,
  btn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    border: "1.5px solid #E2E8F0",
    background: "#F8FAFC",
    cursor: "pointer",
    fontSize: 16,
    fontWeight: 700,
    color: "#475569",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  } as React.CSSProperties,
};

// ── Sidebar style constants ───────────────────────────────────────────────────

const sidebarLabelStyle: React.CSSProperties = {
  fontSize: 9,
  fontWeight: 700,
  color: "rgba(255,255,255,0.45)",
  textTransform: "uppercase",
  letterSpacing: "0.08em",
  marginBottom: 4,
};

const sidebarInputStyle: React.CSSProperties = {
  width: "100%",
  padding: "6px 8px",
  borderRadius: 7,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "#fff",
  fontSize: 12,
  outline: "none",
  boxSizing: "border-box",
};

const sidebarStepperWrap: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
};

const sidebarStepBtn: React.CSSProperties = {
  width: 22, height: 22, borderRadius: 5,
  border: "1px solid rgba(255,255,255,0.2)",
  background: "rgba(255,255,255,0.08)",
  color: "#fff", cursor: "pointer",
  fontSize: 14, fontWeight: 700,
  display: "flex", alignItems: "center", justifyContent: "center",
  flexShrink: 0,
};

// ── Overview agent selector (light theme) ────────────────────────────────────

function OverviewAgentSelect({
  agents, loading, selectedIds, onChange,
}: {
  agents: InventoryAgentItem[];
  loading: boolean;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);

  const sorted = [...agents].sort((a, b) => {
    if (a.isActive === b.isActive) return a.name.localeCompare(b.name);
    return a.isActive ? -1 : 1;
  });
  const filtered = sorted.filter(a => a.name.toLowerCase().includes(search.toLowerCase()));
  const selectedAgents = agents.filter(a => selectedIds.includes(a.id));

  const toggle = (id: string) =>
    onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]);

  return (
    <div>
      {/* Selected chips */}
      {selectedAgents.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
          {selectedAgents.map(a => (
            <span
              key={a.id}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 20, background: "#F0FDF4", border: "1px solid #86EFAC", color: "#16A34A", fontSize: 11, fontWeight: 600 }}
            >
              {a.name}
              <button
                onClick={() => toggle(a.id)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#4ADE80", display: "flex", padding: 0, lineHeight: 1 }}
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Toggle button */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "8px 10px", borderRadius: 8,
          border: open ? "1.5px solid #94A3B8" : "1.5px solid #E2E8F0",
          background: "#F8FAFC",
          color: selectedAgents.length === 0 ? "#94A3B8" : "#0F172A",
          fontSize: 13, cursor: "pointer",
          boxSizing: "border-box",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Search size={12} color="#94A3B8" />
          {loading ? "Loading agents…" : selectedAgents.length === 0 ? "Select agents…" : `${selectedAgents.length} agent${selectedAgents.length > 1 ? "s" : ""} selected`}
        </span>
        <ChevronDown size={13} color="#94A3B8" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </button>

      {/* Dropdown */}
      {open && (
        <div style={{ marginTop: 4, borderRadius: 10, overflow: "hidden", border: "1.5px solid #E2E8F0", background: "#fff", boxShadow: "0 4px 16px rgba(0,0,0,0.08)", zIndex: 50, position: "relative" }}>
          {/* Search */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderBottom: "1px solid #F1F5F9" }}>
            <Search size={11} color="#94A3B8" />
            <input
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search agents…"
              style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#0F172A", fontSize: 12 }}
            />
          </div>
          {/* List */}
          <div style={{ maxHeight: 180, overflowY: "auto" }}>
            {loading && (
              <div style={{ padding: "12px 0", textAlign: "center" }}>
                <Loader2 size={14} color="#94A3B8" style={{ animation: "spin 1s linear infinite" }} />
              </div>
            )}
            {!loading && filtered.length === 0 && (
              <div style={{ padding: "12px 10px", fontSize: 12, color: "#94A3B8", textAlign: "center" }}>
                {search ? "No agents match" : "No agents found"}
              </div>
            )}
            {!loading && filtered.map(agent => {
              const isSel = selectedIds.includes(agent.id);
              const isInactive = !agent.isActive;
              return (
                <button
                  key={agent.id}
                  onClick={() => toggle(agent.id)}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 8,
                    padding: "8px 10px", border: "none", borderBottom: "1px solid #F8FAFC",
                    background: isSel ? "#F0FDF4" : "#fff",
                    cursor: "pointer", textAlign: "left",
                    opacity: isInactive ? 0.5 : 1,
                  }}
                >
                  <div style={{
                    width: 14, height: 14, borderRadius: 3, flexShrink: 0,
                    border: isSel ? "none" : "1.5px solid #CBD5E1",
                    background: isSel ? "#22C55E" : "#fff",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {isSel && <Check size={9} color="#fff" />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: isSel ? 700 : 500, color: isSel ? "#16A34A" : "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {agent.name}
                    </div>
                    <div style={{ fontSize: 10, color: "#94A3B8" }}>
                      {agent.currency}{agent.markupPct > 0 ? ` · +${agent.markupPct}%` : ""}{isInactive ? " · inactive" : ""}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sidebar agent selector ────────────────────────────────────────────────────

function SidebarAgentSelect({
  agents, loading, selectedIds, onChange,
}: {
  agents: InventoryAgentItem[];
  loading: boolean;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);

  // Show ALL agents in the list (active first, then inactive), not just active ones.
  // This ensures agents that were marked inactive after being selected still appear.
  const sorted = [...agents].sort((a, b) => {
    if (a.isActive === b.isActive) return a.name.localeCompare(b.name);
    return a.isActive ? -1 : 1;
  });
  const filtered = sorted.filter(a => a.name.toLowerCase().includes(search.toLowerCase()));

  // Derive chips from the full agents list so previously-selected agents always show
  const selectedAgents = agents.filter(a => selectedIds.includes(a.id));

  const toggle = (id: string) =>
    onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]);

  return (
    <div>
      {/* Selected chips */}
      {selectedAgents.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
          {selectedAgents.map(a => (
            <span
              key={a.id}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 7px", borderRadius: 20, background: "rgba(34,197,94,0.2)", color: "#86EFAC", fontSize: 10, fontWeight: 600 }}
            >
              {a.name}
              <button
                onClick={() => toggle(a.id)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#86EFAC", display: "flex", padding: 0, lineHeight: 1 }}
              >
                <X size={9} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Toggle button */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "6px 8px", borderRadius: 7,
          border: "1px solid rgba(255,255,255,0.15)",
          background: open ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)",
          color: "rgba(255,255,255,0.7)", fontSize: 11, cursor: "pointer",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Search size={10} />
          {selectedAgents.length === 0 ? "Select agents…" : `${selectedAgents.length} selected`}
        </span>
        <ChevronDown size={11} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </button>

      {/* Dropdown */}
      {open && (
        <div style={{ marginTop: 4, borderRadius: 9, overflow: "hidden", border: "1px solid rgba(255,255,255,0.15)", background: "#0f172a" }}>
          {/* Search input */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <Search size={10} color="rgba(255,255,255,0.35)" />
            <input
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search…"
              style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#fff", fontSize: 11}}
            />
          </div>
          {/* List */}
          <div style={{ maxHeight: 160, overflowY: "auto" }}>
            {loading && (
              <div style={{ padding: "10px 0", textAlign: "center" }}>
                <Loader2 size={13} color="rgba(255,255,255,0.4)" style={{ animation: "spin 1s linear infinite" }} />
              </div>
            )}
            {!loading && filtered.length === 0 && (
              <div style={{ padding: "10px 8px", fontSize: 11, color: "rgba(255,255,255,0.35)", textAlign: "center" }}>
                {search ? "No agents match" : "No agents found"}
              </div>
            )}
            {!loading && filtered.map(agent => {
              const isSel = selectedIds.includes(agent.id);
              const isInactive = !agent.isActive;
              return (
                <button
                  key={agent.id}
                  onClick={() => toggle(agent.id)}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 8,
                    padding: "7px 8px", border: "none", borderBottom: "1px solid rgba(255,255,255,0.04)",
                    background: isSel ? "rgba(34,197,94,0.1)" : "none",
                    cursor: "pointer", textAlign: "left",
                    opacity: isInactive ? 0.5 : 1,
                  }}
                >
                  <div style={{
                    width: 13, height: 13, borderRadius: 3, flexShrink: 0,
                    border: isSel ? "none" : "1.5px solid rgba(255,255,255,0.25)",
                    background: isSel ? "#22C55E" : "none",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {isSel && <Check size={8} color="#fff" />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: isSel ? 700 : 500, color: isSel ? "#86EFAC" : "rgba(255,255,255,0.8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {agent.name}
                    </div>
                    <div style={{ fontSize: 9, color: "rgba(255,255,255,0.35)" }}>
                      {agent.currency}{agent.markupPct > 0 ? ` · +${agent.markupPct}%` : ""}{isInactive ? " · inactive" : ""}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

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
  const [vehicleTypes, setVehicleTypes]             = useState<any[]>([]);
  const [guideRoles, setGuideRoles]                 = useState<any[]>([]);
  const [nprPerUsd, setNprPerUsd] = useState<number>(134);
  const [inventoryRoomTypes, setInventoryRoomTypes] = useState<InventoryRoomType[]>([]);
  const [agents, setAgents]           = useState<InventoryAgentItem[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [sidebarEditing, setSidebarEditing] = useState(false);

  const pendingRef    = useRef<Itinerary | null>(null);
  const dayRefs       = useRef<Record<number, HTMLDivElement | null>>({});
  const dragDayRef    = useRef<number | null>(null);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const gitFitType: "GIT" | "FIT" = itinerary
    ? ((itinerary as any).gitFitType?.toUpperCase() === "GIT" || itinerary.groupSize > 6 ? "GIT" : "FIT")
    : "FIT";

  useEffect(() => {
    Promise.all([
  itineraryApi.get(id as string),
  fetchInventoryVehicleTypes(),
  fetchInventoryGuideRoles(),
  fetchInventoryRoomTypes(),
  inventoryApi.getUSDRate(),
  inventoryApi.getAgents()
])
  .then(([it, vTypes, gRoles, rtypes, usdRate, agents]) => {
    setItinerary(it);
    setVehicleTypes(vTypes);
    setGuideRoles(gRoles);
    setInventoryRoomTypes(rtypes);
    setNprPerUsd(usdRate ?? 134);
    setOpenDays({ 1: true });
    setAgents(agents);
  })
      .catch(() => {})
      .finally(() => { setLoading(false); setAgentsLoading(false); });
  }, [id]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); saveNow(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const saveNow = useCallback(async () => {
    const target = pendingRef.current ?? itinerary;
    if (!target) return;
    setSaving(true); setSaveError(null);
    try {
      const updated = await itineraryApi.savePlan(target.id, { days: target.days, agentOverride: target.agentOverride ?? undefined });
      setItinerary(prev => prev ? { ...prev, days: updated.days } : prev);
      setIsDirty(false);
      setLastSaved(new Date());
      pendingRef.current = null;
    } catch (e: any) {
      setSaveError(e?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  }, [itinerary]);

  const mutate = useCallback((updater: (prev: Itinerary) => Itinerary) => {
    setItinerary(prev => {
      if (!prev) return prev;
      const next = updater(prev);
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => saveNow(), 800);
  }, [saveNow]);

  const handleDayUpdate = useCallback((updatedDay: ItineraryDay) => {
    mutate(prev => ({ ...prev, days: prev.days.map(d => d.dayNumber === updatedDay.dayNumber ? updatedDay : d) }));
  }, [mutate]);

  const handleDayReorder = useCallback((fromDayNumber: number, toDayNumber: number) => {
    if (fromDayNumber === toDayNumber) return;
    mutate(prev => {
      const days = [...prev.days];
      const fi = days.findIndex(d => d.dayNumber === fromDayNumber);
      const ti = days.findIndex(d => d.dayNumber === toDayNumber);
      if (fi < 0 || ti < 0) return prev;
      const [moved] = days.splice(fi, 1);
      days.splice(ti, 0, moved);
      return { ...prev, days: days.map((d, i) => ({ ...d, dayNumber: i + 1 })) };
    });
  }, [mutate]);

  const mutateHeader = useCallback((patch: Partial<Itinerary>) => {
    setItinerary(prev => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      pendingRef.current = next;
      setIsDirty(true);
      return next;
    });
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      const target = pendingRef.current;
      if (!target) return;
      setSaving(true); setSaveError(null);
      try {
        await itineraryApi.update(target.id, {
          title:            target.title,
          destination:      target.destination ?? undefined,
          numberOfDays:     target.numberOfDays,
          groupSize:        target.groupSize,
          status:           target.status,
          hasAgentPricing:  target.hasAgentPricing,
          selectedAgentIds: target.selectedAgentIds ?? [],
          startDate:        target.startDate ?? undefined,
          endDate:          target.endDate ?? undefined,
          notes:            target.notes ?? undefined,
        });
        setIsDirty(false);
        setLastSaved(new Date());
        pendingRef.current = null;
      } catch (e: any) {
        setSaveError(e?.message ?? "Save failed");
      } finally {
        setSaving(false);
      }
    }, 800);
  }, []);

  const scrollToDay = useCallback((num: number) => {
    setActiveDay(num);
    setOpenDays(prev => ({ ...prev, [num]: true }));
    setTimeout(() => dayRefs.current[num]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, []);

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
          <button
            onClick={() => router.push("/itinerary/all")}
            style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "#94A3B8", fontSize: 12, fontWeight: 500, marginBottom: 14, padding: 0 }}
          >
            <ArrowLeft size={14} /> All Itineraries
          </button>

          {/* Info card */}
          <div style={{ background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%)", borderRadius: 14, padding: 14, color: "#fff", position: "relative" }}>

            {/* Edit toggle */}
            <button
              onClick={() => setSidebarEditing(v => !v)}
              style={{
                position: "absolute", top: 10, right: 10,
                background: sidebarEditing ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.08)",
                border: "none", borderRadius: 7, cursor: "pointer", color: "#fff",
                width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center",
                transition: "background 0.15s",
              }}
              title={sidebarEditing ? "Done editing" : "Edit details"}
            >
              {sidebarEditing ? <Check size={12} /> : <Edit3 size={12} />}
            </button>

            {!sidebarEditing ? (
              /* ── READ VIEW ── */
              <>
                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8, lineHeight: 1.3, wordBreak: "break-word", paddingRight: 28 }}>
                  {itinerary.title}
                </div>
                {itinerary.destination && (
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", marginBottom: 6, display: "flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={10} /> {itinerary.destination}
                  </div>
                )}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                  <span style={{ fontSize: 10, background: "rgba(255,255,255,0.12)", borderRadius: 6, padding: "3px 7px", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <BarChart2 size={9} /> {itinerary.numberOfDays}D
                  </span>
                  <span style={{ fontSize: 10, background: "rgba(255,255,255,0.12)", borderRadius: 6, padding: "3px 7px", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <Users size={9} /> {itinerary.groupSize} PAX
                  </span>
                  <span style={{ fontSize: 10, background: gitFitType === "GIT" ? "rgba(34,197,94,0.2)" : "rgba(251,191,36,0.2)", color: gitFitType === "GIT" ? "#86EFAC" : "#FCD34D", borderRadius: 6, padding: "3px 7px" }}>
                    {gitFitType}
                  </span>
                  {(itinerary.selectedAgentIds ?? []).length > 0 && (
                    <span style={{ fontSize: 10, background: "rgba(34,197,94,0.2)", color: "#86EFAC", borderRadius: 6, padding: "3px 7px" }}>
                      {(itinerary.selectedAgentIds ?? []).length} Agent{(itinerary.selectedAgentIds ?? []).length > 1 ? "s" : ""}
                    </span>
                  )}
                </div>
                <StatusPill status={(itinerary.status ?? "draft") as StatusKey} />
              </>
            ) : (
              /* ── EDIT VIEW ── */
              <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingRight: 28 }}>

                {/* Title */}
                <div>
                  <div style={sidebarLabelStyle}>Trip Name</div>
                  <input
                    value={itinerary.title}
                    onChange={e => mutateHeader({ title: e.target.value })}
                    style={sidebarInputStyle}
                    placeholder="Trip name…"
                  />
                </div>

                {/* Destination */}
                <div>
                  <div style={sidebarLabelStyle}>Destination</div>
                  <input
                    value={itinerary.destination ?? ""}
                    onChange={e => mutateHeader({ destination: e.target.value || null })}
                    style={sidebarInputStyle}
                    placeholder="e.g. Nepal…"
                  />
                </div>

                {/* Days + PAX row */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div>
                    <div style={sidebarLabelStyle}>Days</div>
                    <div style={sidebarStepperWrap}>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ numberOfDays: Math.max(1, itinerary.numberOfDays - 1) })}>−</button>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#fff", minWidth: 20, textAlign: "center" }}>{itinerary.numberOfDays}</span>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ numberOfDays: itinerary.numberOfDays + 1 })}>+</button>
                    </div>
                  </div>
                  <div>
                    <div style={sidebarLabelStyle}>PAX</div>
                    <div style={sidebarStepperWrap}>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ groupSize: Math.max(1, itinerary.groupSize - 1) })}>−</button>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#fff", minWidth: 20, textAlign: "center" }}>{itinerary.groupSize}</span>
                      <button style={sidebarStepBtn} onClick={() => mutateHeader({ groupSize: itinerary.groupSize + 1 })}>+</button>
                    </div>
                  </div>
                </div>

                {/* Status */}
                <div>
                  <div style={sidebarLabelStyle}>Status</div>
                  <div style={{ display: "flex", gap: 5 }}>
                    {(["draft", "confirmed", "cancelled"] as StatusKey[]).map(s => {
                      const m = STATUS_META[s];
                      const active = itinerary.status === s;
                      return (
                        <button
                          key={s}
                          onClick={() => mutateHeader({ status: s })}
                          style={{
                            flex: 1, padding: "5px 0", borderRadius: 7, border: "none",
                            background: active ? m.bg : "rgba(255,255,255,0.08)",
                            color: active ? m.text : "rgba(255,255,255,0.45)",
                            fontSize: 10, fontWeight: active ? 700 : 500, cursor: "pointer",
                            transition: "all 0.15s",
                          }}
                        >
                          {s.charAt(0).toUpperCase() + s.slice(1)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Agent selector */}
                <div>
                  <div style={sidebarLabelStyle}>Agents</div>
                  <SidebarAgentSelect
                    agents={agents}
                    loading={agentsLoading}
                    selectedIds={itinerary.selectedAgentIds ?? []}
                    onChange={ids => mutateHeader({ selectedAgentIds: ids, hasAgentPricing: ids.length > 0 })}
                  />
                </div>

              </div>
            )}
          </div>
        </div>

        <div style={{ padding: "10px 12px", borderBottom: "1px solid #F8FAFC" }}>
          {NAV_SECTIONS.map(({ id: sid, label, icon: Icon }) => (
            <button key={sid} onClick={() => setSection(sid)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderRadius: 8, border: "none", background: section === sid ? "#EFF6FF" : "none", cursor: "pointer", fontSize: 13, fontWeight: section === sid ? 700 : 500, color: section === sid ? "#1D4ED8" : "#64748B", marginBottom: 1, textAlign: "left" }}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {/* Day nav */}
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

        {/* Save + Proceed */}
        <div style={{ padding: "12px 14px", borderTop: "1px solid #F1F5F9" }}>
          <SaveBtn saving={saving} isDirty={isDirty} lastSaved={lastSaved} saveError={saveError} onSave={saveNow} />
          <button
            onClick={() => router.push(`/itinerary/pricing/${itinerary.id}`)}
            style={{ width: "100%", height: 38, marginTop: 8, borderRadius: 10, border: "none", background: "#EFF6FF", color: "#1D4ED8", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            onMouseEnter={e => { e.currentTarget.style.background = "#DBEAFE"; }}
            onMouseLeave={e => { e.currentTarget.style.background = "#EFF6FF"; }}
          >
            Proceed to Pricing <ArrowRight size={13} />
          </button>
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
          <div style={{ display: "flex", background: "#F8FAFC", borderRadius: 10, padding: 3, gap: 2 }}>
            {NAV_SECTIONS.map(({ id: sid, label, icon: Icon }) => (
              <button key={sid} onClick={() => setSection(sid)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: section === sid ? "#fff" : "none", boxShadow: section === sid ? "0 1px 4px rgba(0,0,0,0.08)" : "none", cursor: "pointer", fontSize: 12, fontWeight: section === sid ? 700 : 500, color: section === sid ? "#0F172A" : "#64748B" }}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
        </header>

        <div style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ maxWidth: 800, margin: "0 auto", padding: "28px 32px" }}>

            {/* ── ITINERARY ── */}
            {section === "itinerary" && (
              <>
                <div style={{ marginBottom: 24 }}>
                  <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 6px", color: "#0F172A" }}>Itinerary Plan</h1>
                  <div style={{ fontSize: 13, color: "#64748B", display: "flex", alignItems: "center", gap: 10 }}>
                    <span>{itinerary.numberOfDays} day{itinerary.numberOfDays !== 1 ? "s" : ""}</span>
                    <span>·</span><span>{itinerary.groupSize} travelers</span>
                    <span>·</span>
                    <span style={{ fontWeight: 700, color: gitFitType === "GIT" ? "#16A34A" : "#D97706" }}>{gitFitType}</span>
                    {itinerary.hasAgentPricing && <><span>·</span><span>Agent pricing</span></>}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
                  {[
                    { label: "Total Days",   value: String(itinerary.numberOfDays), Icon: Calendar,  color: "#3B82F6" },
                    { label: "PAX",          value: String(itinerary.groupSize),    Icon: Users,     color: "#8B5CF6" },
                    { label: "Days Planned", value: String(days.filter(d =>
                      ((d.hotelSelections?.filter(h => h.vendorId)?.length ?? 0)
                        + (d.transportSelections?.filter(t => t.vendorId)?.length ?? 0)
                        + (d.airlineSelections?.filter(a => a.vendorId)?.length ?? 0)
                        + (d.guideSelections?.filter(g => g.serviceId)?.length ?? 0)
                        + (d.permitSelections?.filter(p => p.serviceId)?.length ?? 0)
                        + (d.activitySelections?.filter(a => a.activityId)?.length ?? 0)) > 0
                    ).length), Icon: MapPin, color: "#10B981" },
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
                      <DayAccordion
                        key={day.dayNumber}
                        day={day}
                        itinerary={itinerary}
                        isOpen={!!openDays[day.dayNumber]}
                        isActive={activeDay === day.dayNumber}
                        onToggle={() => setOpenDays(prev => ({ ...prev, [day.dayNumber]: !prev[day.dayNumber] }))}
                        onActivate={() => setActiveDay(day.dayNumber)}
                        onUpdateDay={handleDayUpdate}
                        onReorderDay={handleDayReorder}
                        vehicleTypes={vehicleTypes}
                        guideRoles={guideRoles}
                        gitFitType={gitFitType}
                        inventoryRoomTypes={inventoryRoomTypes}
                        dragDayRef={dragDayRef}
                        dayWrapRef={dayRefs}
                        nprPerUsd={nprPerUsd}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── OVERVIEW ── */}
            {section === "overview" && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 6px", color: "#0F172A" }}>Overview</h1>
                <p style={{ color: "#64748B", fontSize: 13, marginBottom: 24 }}>
                  Edit trip details — changes save automatically.
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>

                  {/* Trip Name */}
                  <OverviewField label="Trip Name">
                    <input
                      value={itinerary.title}
                      onChange={e => mutateHeader({ title: e.target.value })}
                      style={fieldInputStyle}
                      placeholder="Enter trip name…"
                    />
                  </OverviewField>

                  {/* Destination */}
                  <OverviewField label="Destination">
                    <input
                      value={itinerary.destination ?? ""}
                      onChange={e => mutateHeader({ destination: e.target.value || null })}
                      style={fieldInputStyle}
                      placeholder="e.g. Nepal, Tibet…"
                    />
                  </OverviewField>

                  {/* Start & End Date */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <OverviewField label="Start Date">
                      <input
                        type="date"
                        value={itinerary.startDate ?? ""}
                        onChange={e => mutateHeader({ startDate: e.target.value || null })}
                        style={fieldInputStyle}
                      />
                    </OverviewField>
                    <OverviewField label="End Date">
                      <input
                        type="date"
                        value={itinerary.endDate ?? ""}
                        onChange={e => mutateHeader({ endDate: e.target.value || null })}
                        style={fieldInputStyle}
                      />
                    </OverviewField>
                  </div>

                  {/* Group Size & Number of Days */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <OverviewField label="Group Size (PAX)">
                      <div style={stepperStyle.wrap}>
                        <button
                          style={stepperStyle.btn}
                          onClick={() => mutateHeader({ groupSize: Math.max(1, itinerary.groupSize - 1) })}
                        >−</button>
                        <input
                          type="number"
                          min={1}
                          value={itinerary.groupSize}
                          onChange={e => {
                            const v = parseInt(e.target.value, 10);
                            if (!isNaN(v) && v >= 1) mutateHeader({ groupSize: v });
                          }}
                          style={{ ...fieldInputStyle, textAlign: "center", width: 60, fontWeight: 700, fontSize: 16 }}
                        />
                        <button
                          style={stepperStyle.btn}
                          onClick={() => mutateHeader({ groupSize: itinerary.groupSize + 1 })}
                        >+</button>
                      </div>
                    </OverviewField>
                    <OverviewField label="Number of Days">
                      <div style={stepperStyle.wrap}>
                        <button
                          style={stepperStyle.btn}
                          onClick={() => mutateHeader({ numberOfDays: Math.max(1, itinerary.numberOfDays - 1) })}
                        >−</button>
                        <input
                          type="number"
                          min={1}
                          value={itinerary.numberOfDays}
                          onChange={e => {
                            const v = parseInt(e.target.value, 10);
                            if (!isNaN(v) && v >= 1) mutateHeader({ numberOfDays: v });
                          }}
                          style={{ ...fieldInputStyle, textAlign: "center", width: 60, fontWeight: 700, fontSize: 16 }}
                        />
                        <button
                          style={stepperStyle.btn}
                          onClick={() => mutateHeader({ numberOfDays: itinerary.numberOfDays + 1 })}
                        >+</button>
                      </div>
                    </OverviewField>
                  </div>

                  {/* Status */}
                  <OverviewField label="Status">
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["draft", "confirmed", "cancelled"] as StatusKey[]).map(s => {
                        const m = STATUS_META[s];
                        const active = itinerary.status === s;
                        return (
                          <button
                            key={s}
                            onClick={() => mutateHeader({ status: s })}
                            style={{
                              flex: 1,
                              padding: "8px 0",
                              borderRadius: 10,
                              border: active ? `2px solid ${m.dot}` : "1.5px solid #F1F5F9",
                              background: active ? m.bg : "#FAFAFA",
                              color: active ? m.text : "#94A3B8",
                              fontSize: 12,
                              fontWeight: active ? 700 : 500,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 6,
                              transition: "all 0.15s",
                            }}
                          >
                            <span style={{ width: 7, height: 7, borderRadius: "50%", background: active ? m.dot : "#CBD5E1", display: "inline-block" }} />
                            {s.charAt(0).toUpperCase() + s.slice(1)}
                          </button>
                        );
                      })}
                    </div>
                  </OverviewField>

                  {/* Pricing Type */}
                  <OverviewField label="Pricing Type">
                    <div style={{ display: "flex", gap: 8 }}>
                      {(["fit", "git"] as const).map(t => {
                        const active = (itinerary.gitFitType ?? "fit") === t;
                        const colors = t === "git"
                          ? { bg: "#F0FDF4", border: "#22C55E", text: "#16A34A" }
                          : { bg: "#FFF7ED", border: "#F97316", text: "#EA580C" };
                        return (
                          <button
                            key={t}
                            onClick={() => mutateHeader({ gitFitType: t })}
                            style={{
                              flex: 1,
                              padding: "8px 0",
                              borderRadius: 10,
                              border: active ? `2px solid ${colors.border}` : "1.5px solid #F1F5F9",
                              background: active ? colors.bg : "#FAFAFA",
                              color: active ? colors.text : "#94A3B8",
                              fontSize: 13,
                              fontWeight: active ? 700 : 500,
                              cursor: "pointer",
                              transition: "all 0.15s",
                            }}
                          >
                            {t.toUpperCase()}
                          </button>
                        );
                      })}
                    </div>
                  </OverviewField>

                  {/* Agents */}
                  <OverviewField label="Agents">
                    <OverviewAgentSelect
                      agents={agents}
                      loading={agentsLoading}
                      selectedIds={itinerary.selectedAgentIds ?? []}
                      onChange={ids => mutateHeader({ selectedAgentIds: ids, hasAgentPricing: ids.length > 0 })}
                    />
                  </OverviewField>

                  {/* Notes */}
                  <OverviewField label="Notes">
                    <textarea
                      value={itinerary.notes ?? ""}
                      onChange={e => mutateHeader({ notes: e.target.value || null })}
                      rows={3}
                      placeholder="Internal notes about this itinerary…"
                      style={{
                        ...fieldInputStyle,
                        resize: "vertical",
                        lineHeight: 1.5,
                        fontFamily: "inherit",
                      }}
                    />
                  </OverviewField>

                </div>
              </div>
            )}

            {/* ── CLIENT PREVIEW ── */}
            {section === "client-preview" && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 6px", color: "#0F172A" }}>Client Itinerary</h1>
                <p style={{ color: "#64748B", fontSize: 13, marginBottom: 24 }}>Preview exactly what the client will receive.</p>
                <ClientItinerary itinerary={itinerary} />
              </div>
            )}

            {/* ── OFFICE SHEET ── */}
            {section === "office-preview" && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 600, margin: "0 0 6px", color: "#0F172A" }}>Office Booking Sheet</h1>
                <p style={{ color: "#64748B", fontSize: 13, marginBottom: 24 }}>Internal operational view with editable fields.</p>
                <OfficeItinerary itinerary={itinerary} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}