// types/vendor.ts

export interface VendorCategory {
  id: string; name: string; sortOrder: number; isActive: boolean;
}

export interface RoomTypeRate {
  roomTypeName: string;
  nettPayable:  Record<string, number>;
  fit:          Record<string, number>;
  git:          Record<string, number>;
}
export interface MealExtraService {
  name: string; unit: string; nettRate: number; fitRate: number; gitRate: number; mandatory: boolean;
}
export interface ChildPricingBracket {
  label: string; ageFrom: number; ageTo: number; fitPct: number; gitPct: number;
}
export interface AgentPricing  { agent: string; currency: string; markup: number; }
/** @deprecated Use AgentPricing */
export type MarketPricing = AgentPricing;
export interface CustomRoomType {
  roomName: string; validFrom: string; validTo: string;
  includedRate: number; netPayable: number; description: string;
}
export interface RateSeason { name: string; dateFrom: string; dateTo: string; multiplier: number; }
export interface CancellationPolicy { daysBeforeArrival: number; chargePct: number; note?: string; }
export interface InclusionTag { label: string; included: boolean; }
export interface AdditionalProduct { name: string; unit: string; currency: string; fitRate: number; gitRate: number; }

export interface PartnerGroup {
  id: string; categoryId: string; name: string; color: string | null;
  description: string | null; baseCommPct: number;
  fitMargin: number; gitMargin: number; commissionMargin: number;
  code: string | null; sortOrder: number;
}

/** One hotel rate-validity period (a full copy of check-in/out, accommodation type,
 *  room rates, meals/services and packages). The vendor's top-level rate fields
 *  are the "base" validity; these are the additional ones. */
export interface HotelValidity {
  id: string;
  validFrom: string;
  validTo: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  isTrekkingLodge?: boolean;
  roomTypeRates?: any[];
  mealExtraServices?: any[];
  additionalProducts?: any[];
  activityVendorRates?: any[];
}

export interface Vendor {
  id: string; categoryId: string; category: VendorCategory; code: string;
  partnerGroupId: string | null; partnerGroupName: string | null;
  name: string; businessName: string | null; description: string | null;
  contactPerson: string | null; position: string | null;
  phone: string | null; whatsapp: string | null; email: string | null;
  city: string | null; address: string | null; starRating: number | null;
  vatPan: string | null; tdsApplicable: boolean; tdsRateOverride: number | null;
  financialPolicyId: string | null;
  bankName: string | null; accountNumber: string | null;
  contractStart: string | null; contractEnd: string | null;
  paymentTerms: string | null; currency: string; internalRating: number | null;
  roomTypeRates: RoomTypeRate[] | null;
  mealExtraServices: MealExtraService[] | null;
  childPricing: ChildPricingBracket[] | null;
  agentPricing: AgentPricing[] | null;
  customRoomTypes: CustomRoomType[] | null;
  rateSeasons: RateSeason[] | null;
  cancellationPolicy: CancellationPolicy[] | null;
  inclusionTags: InclusionTag[] | null;
  singleSupplementPct: number | null; extraBedRate: number | null; focEveryNRooms: number | null;
  // Hotel/accommodation vendors only — true for trekking lodges/teahouses,
  // which are excluded from single-supplement costing on the itinerary
  // costing sheet. Defaults to false.
  isTrekkingLodge: boolean;
  additionalProducts: AdditionalProduct[] | null;
  // Hotel rate validities: dates of the base rates + additional validity copies
  rateValidityFrom?: string | null;
  rateValidityTo?: string | null;
  rateValidities?: HotelValidity[] | null;
  docPanVat: string | null; docCompanyReg: string | null; docTaxClearance: string | null;
  docMasterAgreement: string | null; docBusinessLicense: string | null;
  status: 'active' | 'inactive' | 'pending'; tier: 'Primary' | 'Secondary' | 'Tertiary';
  notes: string | null; createdAt: string; updatedAt: string;
}

export interface CategoryStat { categoryId: string; categoryName: string; count: number; }

export type CreateVendorPayload = Partial<Omit<Vendor, 'id' | 'category' | 'createdAt' | 'updatedAt'>> & { categoryId: string; name: string; };
export type UpdateVendorPayload = Partial<CreateVendorPayload>;
export interface VendorQuery { search?: string; categoryId?: string; status?: string; tier?: string; fiscalYearId?: string; }

// ── Change Log types ──────────────────────────────────────────────────────────

export interface VendorChangeLogUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface FieldChange {
  field: string;
  oldValue: any;
  newValue: any;
}

export type VendorChangeType = 'CREATE' | 'UPDATE' | 'DELETE';

export interface VendorChangeLog {
  id: string;
  vendorId: string;
  changedBy: string | null;
  changedByUser: VendorChangeLogUser | null;
  changeType: VendorChangeType;
  /** Populated for UPDATE logs; empty array for CREATE / DELETE */
  changes: FieldChange[];
  /** Full vendor snapshot before the change. null for CREATE. */
  previousData: Record<string, any> | null;
  /** Full vendor snapshot after the change. null for DELETE. */
  newData: Record<string, any> | null;
  createdAt: string;
}

export interface VendorChangeLogQuery {
  page?: number;
  limit?: number;
  changeType?: VendorChangeType;
  startDate?: string;
  endDate?: string;
}

export interface PaginatedChangeLogs {
  data: VendorChangeLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ServiceType = 'Transport' | 'Airline';
export type ServiceStatus = 'active' | 'inactive' | 'pending';
 
export interface Service {
  id: string;
  code: string;
  name: string;
  serviceType: ServiceType;
  description?: string;
  status: ServiceStatus;
  currency: string;
  // Transport fields
  transportRates?: TransportServiceRate[];
  // Airline fields
  airlineRates?: AirlineServiceRate[];
  createdAt?: string;
  updatedAt?: string;
}
 
export interface TransportServiceRate {
  id: string;
  vehicleTypeId: string;
  vehicleTypeName: string;
  vehicleMarkup: number;
  serviceId: string;
  serviceName: string;
  partnerType: 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';
  baseRate: number;
  partnerMargin: number;
  km: number | null;
  totalUsd: number;
}
 
export interface AirlineServiceRate {
  id: string;
  from: string;
  to: string;
  classType: 'Economy' | 'Business';
  nettRate: number;
  fitRate: number;
  gitRate: number;
}
 
export interface CreateServicePayload {
  name: string;
  serviceType: ServiceType;
  description?: string;
  status?: ServiceStatus;
  currency?: string;
  transportRates?: Omit<TransportServiceRate, 'id'>[];
  airlineRates?: Omit<AirlineServiceRate, 'id'>[];
}
 
export type UpdateServicePayload = Partial<CreateServicePayload>;
 
export interface ServiceStat {
  serviceType: ServiceType;
  count: number;
}