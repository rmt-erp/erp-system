// ─────────────────────────────────────────────────────────────────────────────
// Plan page shared types & constants
// ─────────────────────────────────────────────────────────────────────────────

export type SectionKey = "overview" | "itinerary" | "client-preview" | "office-preview";
export type StatusKey   = "draft" | "confirmed" | "cancelled";
export type AddItemType = "hotel" | "transport" | "airline" | "guide" | "permit" | "activity" | "activitySupplier";

export interface SelectOption {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
  raw?: any;
}

// Airline partner group (Service > Partner Group > Airline module)
export interface AirlinePartnerGroup {
  id: string;
  name: string;
  airlineType: "local" | "foreigner";
  code?: string | null;
}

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
}

// A selected/assigned package with chosen pricing rows
export interface AssignedPackage {
  packageId: string;
  packageName: string;
  selectedPricingRowIds: string[]; // which PackagePricingRow ids are selected
  pricingRows: PackagePricingRow[];
}

export interface InventoryRoomType {
  id: string;
  name: string;
  capacity: number | null;
  sortOrder?: number;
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