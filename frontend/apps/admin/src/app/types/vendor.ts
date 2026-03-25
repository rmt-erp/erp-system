// types/vendor.ts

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
  additionalProducts: AdditionalProduct[] | null;
  docPanVat: string | null; docCompanyReg: string | null; docTaxClearance: string | null;
  docMasterAgreement: string | null; docBusinessLicense: string | null;
  status: 'active' | 'inactive' | 'pending'; tier: 'Primary' | 'Secondary' | 'Tertiary';
  notes: string | null; createdAt: string; updatedAt: string;
}

export interface CategoryStat { categoryId: string; categoryName: string; count: number; }

export type CreateVendorPayload = Partial<Omit<Vendor, 'id' | 'category' | 'createdAt' | 'updatedAt'>> & { categoryId: string; name: string; };
export type UpdateVendorPayload = Partial<CreateVendorPayload>;
export interface VendorQuery { search?: string; categoryId?: string; status?: string; tier?: string; }

// ── Category (from inventory module) ─────────────────────────────────────────
// export interface VendorCategory {
//   id: string;
//   name: string;
//   sortOrder: number;
//   isActive: boolean;
// }

// // ── Additional product row ────────────────────────────────────────────────────
// export interface AdditionalProduct {
//   name: string;
//   unit: string;
//   currency: string;
//   fitRate: number;
//   gitRate: number;
// }

// // ── Main Vendor interface ─────────────────────────────────────────────────────
// export interface Vendor {
//   id: string;
//   categoryId: string;
//   category: VendorCategory;
//   code: string;                         // auto-generated ERP code

//   // Classification
//   partnerGroup: string | null;

//   // Basic Details
//   name: string;
//   contactPerson: string | null;
//   position: string | null;
//   phone: string | null;
//   whatsapp: string | null;
//   email: string | null;
//   city: string | null;
//   address: string | null;
//   starRating: number | null;

//   // Financial & Contract
//   vatPan: string | null;
//   tdsApplicable: boolean;
//   tdsRate: number | null;
//   bankName: string | null;
//   accountNumber: string | null;
//   contractStart: string | null;
//   contractEnd: string | null;
//   paymentTerms: string | null;
//   currency: string;
//   internalRating: number | null;

//   // Products & Rates
//   roomRates: Record<string, Record<string, number>> | null;
//   singleSupplementPct: number | null;
//   extraBedRate: number | null;
//   focEveryNRooms: number | null;
//   additionalProducts: AdditionalProduct[] | null;

//   // Compliance docs (file paths / URLs)
//   docPanVat: string | null;
//   docCompanyReg: string | null;
//   docTaxClearance: string | null;
//   docMasterAgreement: string | null;
//   docBusinessLicense: string | null;

//   // Meta
//   status: 'active' | 'inactive' | 'pending';
//   tier: 'Primary' | 'Secondary' | 'Tertiary';
//   notes: string | null;
//   createdAt: string;
//   updatedAt: string;
// }

// // ── Stats (overview grid) ─────────────────────────────────────────────────────
// export interface CategoryStat {
//   categoryId: string;
//   categoryName: string;
//   count: number;
// }

// // ── API payloads ──────────────────────────────────────────────────────────────
// export interface CreateVendorPayload {
//   // Step 1 — Classification
//   categoryId: string;
//   partnerGroup?: string;

//   // Step 2 — Basic Details
//   name: string;
//   contactPerson?: string;
//   position?: string;
//   phone?: string;
//   whatsapp?: string;
//   email?: string;
//   city?: string;
//   address?: string;
//   starRating?: number;

//   // Step 3 — Financial & Contract
//   vatPan?: string;
//   tdsApplicable?: boolean;
//   tdsRate?: number;
//   bankName?: string;
//   accountNumber?: string;
//   contractStart?: string;
//   contractEnd?: string;
//   paymentTerms?: string;
//   currency?: string;
//   internalRating?: number;

//   // Step 4 — Products & Rates
//   roomRates?: Record<string, Record<string, number>>;
//   singleSupplementPct?: number;
//   extraBedRate?: number;
//   focEveryNRooms?: number;
//   additionalProducts?: AdditionalProduct[];

//   // Step 5 — Compliance (uploaded file paths)
//   docPanVat?: string;
//   docCompanyReg?: string;
//   docTaxClearance?: string;
//   docMasterAgreement?: string;
//   docBusinessLicense?: string;

//   // Meta
//   status?: 'active' | 'inactive' | 'pending';
//   tier?: 'Primary' | 'Secondary' | 'Tertiary';
//   notes?: string;
// }

// export type UpdateVendorPayload = Partial<CreateVendorPayload>;

// export interface VendorQuery {
//   search?: string;
//   categoryId?: string;
//   status?: string;
//   tier?: string;
// }