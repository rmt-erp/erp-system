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