// ─────────────────────────────────────────────────────────────────────────────
// Plan page shared types & constants
// ─────────────────────────────────────────────────────────────────────────────

export type SectionKey = "overview" | "itinerary" | "edit-pdf";
export type StatusKey   = "draft" | "confirmed" | "cancelled";
export type AddItemType = "hotel" | "transport" | "airline" | "guide" | "permit" | "activity" | "activitySupplier" | "partnerInbound";

export interface SelectOption {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
  raw?: any;
}

// Airline partner group (Service > Partner Group > Airline module).
// "international" and "charter" are synthetic entries (see fetchAirlinePartnerGroups) —
// international / charter airline services have no real Partner Group record, so
// there's no backing row for it; it's always shown so those services stay
// reachable from the picker.
export interface AirlinePartnerGroup {
  id: string;
  name: string;
  airlineType: "local" | "foreigner" | "international" | "charter";
  code?: string | null;
}

/** Synthetic group id used for the always-present "International" tile. */
export const INTERNATIONAL_AIRLINE_GROUP_ID = "__international__";

/** Synthetic group id used for the always-present "Charter Flight" tile. */
export const CHARTER_AIRLINE_GROUP_ID = "__charter__";

/** International + Charter airlines have no partner group and share the same flat-USD, editable-fare model. */
export const isFlatFareAirlineType = (t?: string | null): boolean =>
  t === "international" || t === "charter";

// Hotel room types resolved from inventory
export interface ResolvedRoomType {
  roomTypeName: string;
  capacity: number;
  nettPayable: Record<string, number>;
  fit: Record<string, number>;
  git: Record<string, number>;
}

// A season with its room-type tiers
export interface HotelSeasonSlot {
  name: string;
  dateFrom?: string;
  dateTo?: string;
  roomTypes: ResolvedRoomType[];
}

// An inventory slot from vendor.hotelRooms enriched with seasons
export interface HotelInventorySlot {
  name: string;
  quantity: number;
  seasons: HotelSeasonSlot[];
  roomTypes: ResolvedRoomType[];
}

// A room type selected/assigned for booking
export interface AssignedRoomType {
  roomTypeName: string;
  capacity: number;
  _quantity: number;
}

// Vendor package pricing row
export interface PackagePricingRow {
  id: string;
  label: string;
  nett: number;
  fit: number;
  git: number;
}

// Vendor package day
export interface PackageDay {
  id: string;
  dayNumber: number;
  title: string;
  activities: string[];
}

// Room bundled with a hotel package (set on the vendor's package, "Assign Room").
// Rates are per room, per night, in the vendor's currency.
export interface PackageAssignedRoom {
  roomName: string;  // room inventory / category (basic details step), "" when the hotel has none
  roomType: string;
  nett: number;
  fit: number;
  git: number;
}

// Vendor package
export interface VendorPackage {
  id: string;
  name: string;
  duration: string;
  description: string;
  inclusions: string[];
  pricing: PackagePricingRow[];
  days: PackageDay[];
  validFrom?: string;
  validUntil?: string;
  assignedRoom?: PackageAssignedRoom | null;
}

// A selected/assigned package with chosen pricing rows
export interface AssignedPackage {
  packageId: string;
  packageName: string;
  selectedPricingRowIds: string[]; // which PackagePricingRow ids are selected
  pricingRows: PackagePricingRow[];
  /** Room bundled with the package, copied from the vendor package when it is selected. */
  assignedRoom?: PackageAssignedRoom | null;
  /** Nights the bundled room covers (package days - 1), copied at selection time. */
  assignedRoomNights?: number;
}

// One "child" activity + its pricing living under an Activity Supplier vendor
// (vendor.activityVendorRates[]). A single vendor can offer several of these —
// the user picks one or many when adding the vendor to a day.
export interface ActivitySupplierRate {
  key: string; // stable id: rate._key if present, else array index as string
  name: string;
  description?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  baseRate: number;    // vendor-currency nett rate (used for agent pricing)
  sellingRate: number; // vendor-currency selling rate (used when no agent match)
  markup: number;
}

// An ActivitySupplierRate with its price ALREADY resolved to what will
// actually be charged (USD, agent-aware) — used by the activity picker so
// what the user sees matches exactly what gets added to the day.
export interface ActivitySupplierRateWithPrice extends ActivitySupplierRate {
  resolvedPrice: number; // USD — agent price if matched, else selling price
  isAgentPrice: boolean; // true if resolvedPrice came from an agent match
}

export interface InventoryRoomType {
  id: string;
  name: string;
  capacity: number | null;
  sortOrder?: number;
}

// A capacity tier actually available from the hotels booked on this
// itinerary's days — i.e. the SAME rooms/prices visible in the costing
// hotel section, not the abstract global "Settings → Room Types" list.
export interface HotelCapacityTier {
  capacity: number;
  /** Exact room/tier name as it appears in that hotel's pricing (e.g. "Double", "Deluxe Twin") */
  roomTypeName: string;
  /** true if this capacity comes from a room the group actually has assigned/selected, not just available */
  isAssigned: boolean;
  /** hotel/vendor name this tier was sourced from, for display */
  vendorName?: string;
}

/**
 * Scans every hotel selection across every day of the itinerary and returns
 * one entry per distinct capacity tier, preferring rooms that are actually
 * ASSIGNED (selected) in the costing hotel section over merely-available
 * room price lines. This is the source of truth the Tour Leader room picker
 * should use, so "Capacity 1" / "Capacity 2" map to the exact same room
 * names & prices already chosen in costing — not a disconnected global list.
 */
export function getHotelCapacityTiers(days: any[] | null | undefined): HotelCapacityTier[] {
  const byCap = new Map<number, HotelCapacityTier>();

  for (const day of days ?? []) {
    for (const h of day?.hotelSelections ?? []) {
      if (!h?.vendorId) continue;

      // 1. Prefer the rooms actually assigned/selected for this hotel
      const assigned: Array<{ roomTypeName: string; capacity: number }> =
        h._assignedRoomTypes ?? h._assignedRooms ?? [];
      for (const r of assigned) {
        if (!r || typeof r.capacity !== "number" || r.capacity <= 0) continue;
        const existing = byCap.get(r.capacity);
        if (!existing || !existing.isAssigned) {
          byCap.set(r.capacity, {
            capacity: r.capacity,
            roomTypeName: r.roomTypeName || `Capacity ${r.capacity}`,
            isAssigned: true,
            vendorName: h.vendorName,
          });
        }
      }

      // 2. Fill in any other capacities the hotel offers but the group
      //    didn't pick (so the tour leader can still cover a tier the
      //    group itself doesn't need, e.g. a single room for 1 leader).
      const priced: Record<string, { capacity: number; roomTypeName: string }> =
        h._pricing?.roomPrices ?? {};
      for (const line of Object.values(priced)) {
        if (!line || typeof line.capacity !== "number" || line.capacity <= 0) continue;
        if (!byCap.has(line.capacity)) {
          byCap.set(line.capacity, {
            capacity: line.capacity,
            roomTypeName: line.roomTypeName || `Capacity ${line.capacity}`,
            isAssigned: false,
            vendorName: h.vendorName,
          });
        }
      }
    }
  }

  return Array.from(byCap.values()).sort((a, b) => a.capacity - b.capacity);
}

export interface LocalDayItem {
  id: string;
  type: AddItemType;
  name: string;
  summary: string;
  selectionData: any;
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

export const STATUS_META: Record<StatusKey, { bg: string; text: string; dot: string }> = {
  draft:     { bg: "#F1F5F9", text: "#64748B", dot: "#94A3B8" },
  confirmed: { bg: "#F0FDF4", text: "#16A34A", dot: "#22C55E" },
  cancelled: { bg: "#FFF1F2", text: "#E11D48", dot: "#FB7185" },
};

export const TYPE_META: Record<AddItemType, { label: string; bg: string; text: string; accent: string }> = {
  hotel:     { label: "Hotel",     bg: "#EEF2FF", text: "#4F46E5", accent: "#6366F1" },
  transport: { label: "Transport", bg: "#FFF7ED", text: "#EA580C", accent: "#F97316" },
  airline:   { label: "Airline",   bg: "#F0F9FF", text: "#0891B2", accent: "#06B6D4" },
  guide:     { label: "Guide",     bg: "#F0FDF4", text: "#16A34A", accent: "#22C55E" },
  permit:    { label: "Permit",    bg: "#FFF1F2", text: "#E11D48", accent: "#F43F5E" },
  activity:  { label: "Activity",  bg: "#F5F3FF", text: "#7C3AED", accent: "#8B5CF6" },
  activitySupplier: { label: "Activity Supplier", bg: "#ECFEFF", text: "#0E7490", accent: "#06B6D4" },
  partnerInbound: { label: "Partner Inbound", bg: "#F1F5F9", text: "#334155", accent: "#64748B" },
};

export const DAY_COLORS = [
  { bg: "#E8F4FD", accent: "#2196F3" },
  { bg: "#FFF3E0", accent: "#FF9800" },
  { bg: "#F3E5F5", accent: "#9C27B0" },
  { bg: "#E8F5E9", accent: "#4CAF50" },
  { bg: "#FCE4EC", accent: "#E91E63" },
  { bg: "#FFF9C4", accent: "#F9A825" },
  { bg: "#E0F2F1", accent: "#009688" },
];

export const PAGE_SIZE = 20;
export const ACTIVITY_VISIBLE_STEP = 20;

// ─────────────────────────────────────────────────────────────────────────────
// Style constants
// ─────────────────────────────────────────────────────────────────────────────

export const fieldInputStyle: React.CSSProperties = {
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

export const stepperStyle = {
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

export const sidebarLabelStyle: React.CSSProperties = {
  fontSize: 9,
  fontWeight: 700,
  color: "rgba(255,255,255,0.45)",
  textTransform: "uppercase",
  letterSpacing: "0.08em",
  marginBottom: 4,
};

export const sidebarInputStyle: React.CSSProperties = {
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

export const sidebarStepperWrap: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
};

export const sidebarStepBtn: React.CSSProperties = {
  width: 22, height: 22, borderRadius: 5,
  border: "1px solid rgba(255,255,255,0.2)",
  background: "rgba(255,255,255,0.08)",
  color: "#fff", cursor: "pointer",
  fontSize: 14, fontWeight: 700,
  display: "flex", alignItems: "center", justifyContent: "center",
  flexShrink: 0,
};