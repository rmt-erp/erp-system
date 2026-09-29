// Types for the Plan Itinerary module

import type {
  Itinerary,
  ItineraryDay,
  ItineraryHotelSelection,
  ItineraryTransportSelection,
  ItineraryAirlineSelection,
  ItineraryGuideSelection,
  ItineraryPermitSelection,
  ItineraryActivitySelection,
  ItineraryActivitySupplierSelection,
  ItineraryAgentOverride,
  ItineraryHotelMealLine,
  ItineraryHotelProductLine,
  ItineraryHotelPackageLine,
  ItineraryTourLeaderRoom,
} from "@/lib/api/itineraryApi";

export type {
  Itinerary,
  ItineraryDay,
  ItineraryHotelSelection,
  ItineraryHotelMealLine,
  ItineraryHotelProductLine,
  ItineraryHotelPackageLine,
  // ItineraryHotelPackagePricingRow,
  ItineraryTransportSelection,
  ItineraryAirlineSelection,
  ItineraryGuideSelection,
  ItineraryPermitSelection,
  ItineraryActivitySelection,
  ItineraryActivitySupplierSelection,
  ItineraryAgentOverride,
  ItineraryTourLeaderRoom,
};

// ── Vendor (hotel) shapes ─────────────────────────────────────────────────────

export interface RoomTypeRate {
  roomTypeName: string;
  nettPayable:  Record<string, number>;
  fit:          Record<string, number>;
  git:          Record<string, number>;
}

export interface VendorForPlan {
  id: string;
  name: string;
  code: string;
  categoryId: string;
  // Hotel
  roomTypeRates?: RoomTypeRate[] | null;
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  currency?: string;
  // Activity Supplier
  activityVendorRates?: Array<{
    name: string;
    validFrom?: string | null;
    validTo?: string | null;
    baseRate: number;
    sellingRate: number;
    totalUsd: number;
    markup: number;
  }> | null;
  // Transport
  transportVendorRates?: Array<{
    vehicleTypeId: string;
    vehicleTypeName: string;
    serviceId: string;
    serviceName: string;
    partnerType: string;
    baseRate: number;
    partnerMargin: number;
    vehicleMarkup: number;
    km?: number | null;
    totalUsd: number;
    pricingType?: string | null;
    perPersonTotalUsd?: number | null;
    reservationTotalUsd?: number | null;
    description?: string | null;
  }> | null;
}

// ── Service (transport / airline / guide / permit) shapes ──────────────────────

export interface GuideStaffRate {
  paymentPerDay: number;
  markupPercentage: number;
  baseRateWithMarkup: number;
  totalNpr: number;
  totalUsd: number;
  roleId?: string | null;
  roleName?: string | null;
  /** Guide-transport flag from the Services module — price editable per pax column on the Pricing Sheet. */
  isGuideTransport?: boolean;
}

export interface PermitRate {
  id?: string;
  name: string;
  shortDescription: string | null;
  basePrice: number;
  markupPercentage: number;
  totalNpr: number;
  totalUsd: number;
}

export interface AirlineSectorV2 {
  id: string;
  inventorySectorId: string;
  sectorName: string;
  baseFareRate: number;
  fuelSurchargeRate: number;
  airportTaxRate: number;
  economySellingNPR: number;
  economySellingUSD: number;
  businessSellingNPR: number;
  businessSellingUSD: number;
  commissionSellingNPR: number;
  commissionSellingUSD: number;
  currency: string;
  routeType: string;
}

export interface ServiceForPlan {
  id: string;
  name: string;
  code: string;
  categoryId: string;
  category?: { id: string; name: string };
  // Transport
  transportVendorRates?: Array<{
    vehicleTypeId: string;
    vehicleTypeName: string;
    serviceId: string;
    serviceName: string;
    partnerType: string;
    baseRate: number;
    totalUsd: number;
    pricingType?: string | null;
    description?: string | null;
  }> | null;
  // Guide
  guideStaffRates?: GuideStaffRate[] | null;
  // Permit
  permitRates?: PermitRate[] | null;
  // Airline
  airlineV2?: {
    sectors?: AirlineSectorV2[];
  } | null;
}

// ── Agent ─────────────────────────────────────────────────────────────────────

export interface AgentForPlan {
  id: string;
  name: string;
  invoicingCurrency: string;
  markupPct: number;
}

// ── Activity ──────────────────────────────────────────────────────────────────

export interface ActivityForPlan {
  id: string;
  productName: string;
  description?: string | null;
  isActive: boolean;
}

// ── Pricing calculation results ───────────────────────────────────────────────

export interface HotelPricingRow {
  dayNumber: number;
  vendorName: string;
  roomTypeName: string;
  capacity: number;
  // Raw prices (USD)
  nettPayable: number;
  fitPrice: number;
  gitPrice: number;
  agentPriceOverride?: number | null;
  // Computed
  totalRoomPrice: number;
  perPersonPrice: number;
  pricingType: 'nett' | 'fit' | 'git' | 'agent';
  currency: string;
  // Full vendor pricing data carried forward from selection
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  mealLines?: ItineraryHotelMealLine[] | null;
  productLines?: ItineraryHotelProductLine[] | null;
  packageLines?: ItineraryHotelPackageLine[] | null;
  // Partner group the hotel vendor belongs to (e.g. "Group A"), if any
  partnerGroupName?: string | null;
}

export interface TransportPricingRow {
  dayNumber: number;
  vendorName: string;
  vehicleType: string;
  capacity: number | null;
  isReserved: boolean;
  totalPrice: number;
  perPersonPrice: number | null;
  currency: string;
  allVehicleRates?: Array<{
    vehicleTypeId: string;
    vehicleTypeName: string;
    totalUsd: number;
    pricingType?: string | null;
  }>;
  selectedVehicleTypeId?: string;
}

export interface AirlinePricingRow {
  dayNumber: number;
  vendorName: string;
  sectorName: string;
  sellingPrice: number;
  agentPrice: number | null;
  currency: string;
}

export interface GuidePricingRow {
  dayNumber: number;
  serviceName: string;
  roleName: string | null;
  paymentPerDay: number;
  totalPrice: number;
  perPersonPrice: number | null;
  currency: string;
}

export interface PermitPricingRow {
  dayNumber: number;
  serviceName: string;
  permitName: string | null;
  totalNpr: number;
  totalUsd: number;
  currency?: string;
}

export interface ActivityPricingRow {
  dayNumber: number;
  activityName: string;
  sellingPrice: number | null;
  agentPrice: number | null;
  currency: string;
}

export interface ActivitySupplierPricingRow {
  dayNumber: number;
  vendorName: string;
  activityName: string | null;
  totalUsd: number;
  agentPrice: number | null;
  currency: string;
}

export interface PricingBreakdown {
  hotels: HotelPricingRow[];
  transports: TransportPricingRow[];
  airlines: AirlinePricingRow[];
  guides: GuidePricingRow[];
  permits: PermitPricingRow[];
  activities: ActivityPricingRow[];
  activitySuppliers: ActivitySupplierPricingRow[];
}

// ── Tour Leader room allocation ─────────────────────────────────────────────

/**
 * Given the set of capacity tiers the user has selected (e.g. [2, 1]) and the
 * number of tour leaders to accommodate, work out exactly how many rooms of
 * each capacity are needed — no manual quantity entry, no over/under count.
 *
 * Algorithm: process selected capacities largest-first, filling as many
 * whole rooms of each capacity as fit into the remaining leader count
 * (floor division), then move to the next-smaller capacity for the
 * remainder. If a remainder is still left after the smallest selected tier
 * (e.g. 1 leader left over and the smallest tier is Capacity 2), one extra
 * room of the smallest tier is added to fully cover it.
 *
 * Examples:
 *   caps=[1],    leaders=3  → 3× Capacity 1                (3 rooms = 3)
 *   caps=[2,1],  leaders=3  → 1× Capacity 2 + 1× Capacity 1 (2 + 1 = 3)
 *   caps=[3],    leaders=3  → 1× Capacity 3                (1 room covers 3)
 *   caps=[3],    leaders=4  → 2× Capacity 3                (rounds up, covers 4 in 6 cap)
 *   caps=[3,1],  leaders=4  → 1× Capacity 3 + 1× Capacity 1 (3 + 1 = 4)
 */
export function computeOptimalTourLeaderRoomCounts(
  selectedCapacities: number[],
  tourLeaderCount: number,
): Record<number, number> {
  const counts: Record<number, number> = {};
  if (tourLeaderCount <= 0 || selectedCapacities.length === 0) return counts;

  // De-dupe + sort descending so we fill the largest rooms first
  const sorted = Array.from(new Set(selectedCapacities))
    .filter((c) => c > 0)
    .sort((a, b) => b - a);
  if (sorted.length === 0) return counts;

  let remaining = tourLeaderCount;
  for (const cap of sorted) {
    const roomsNeeded = Math.floor(remaining / cap);
    if (roomsNeeded > 0) {
      counts[cap] = roomsNeeded;
      remaining -= roomsNeeded * cap;
    }
  }

  // Leftover leaders that didn't divide evenly into any selected tier —
  // round up using the smallest selected capacity so everyone is covered.
  if (remaining > 0) {
    const smallest = sorted[sorted.length - 1];
    counts[smallest] = (counts[smallest] ?? 0) + 1;
  }

  return counts;
}

/**
 * Drops malformed tour-leader room entries (missing/invalid capacity or
 * quantity) so the UI never renders "undefined× Capacity undefined".
 * Legacy/corrupted records (e.g. saved before validation was tightened, or
 * partially-written by a failed save) are filtered out rather than crashing
 * the summary display. Call this on every load of itinerary data that
 * includes tourLeaderRooms.
 */
export function sanitizeTourLeaderRooms(
  rooms: ItineraryTourLeaderRoom[] | null | undefined,
): ItineraryTourLeaderRoom[] {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .filter(
      (r): r is ItineraryTourLeaderRoom =>
        !!r &&
        typeof r.capacity === "number" && Number.isFinite(r.capacity) && r.capacity > 0 &&
        typeof r.quantity === "number" && Number.isFinite(r.quantity) && r.quantity > 0,
    )
    // Normalize a missing/blank roomTypeName (legacy records, or a name
    // that failed to resolve at save-time) so nothing ever renders blank
    // or "undefined" in the Overview / costing summaries.
    .map((r) => ({
      ...r,
      roomTypeName: r.roomTypeName && r.roomTypeName.trim().length > 0
        ? r.roomTypeName
        : `Capacity ${r.capacity}`,
    }));
}
export function buildOptimalTourLeaderRooms(
  selectedCapacities: number[],
  tourLeaderCount: number,
  capacityToRoomTypeName: Map<number, string>,
): ItineraryTourLeaderRoom[] {
  const counts = computeOptimalTourLeaderRoomCounts(selectedCapacities, tourLeaderCount);
  return Object.entries(counts)
    .map(([capStr, quantity]) => {
      const capacity = Number(capStr);
      return {
        roomTypeName: capacityToRoomTypeName.get(capacity) ?? `Capacity ${capacity}`,
        capacity,
        quantity,
      };
    })
    .sort((a, b) => b.capacity - a.capacity);
}