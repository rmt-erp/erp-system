import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { FinancialPolicy } from '../../settings/src/financial-policy/entities/financial-policy.entity';
export type VendorStatus = 'active' | 'inactive' | 'pending';
export type VendorTier = 'Primary' | 'Secondary' | 'Tertiary';
export interface RoomTypeRate {
    roomTypeName: string;
    nettPayable: Record<string, number>;
    fit: Record<string, number>;
    git: Record<string, number>;
}
export interface MealExtraService {
    name: string;
    unit: string;
    nettRate: number;
    fitRate: number;
    gitRate: number;
    mandatory: boolean;
}
export interface ChildPricingBracket {
    label: string;
    ageFrom: number;
    ageTo: number;
    fitPct: number;
    gitPct: number;
}
export interface MarketPricing {
    market: string;
    currency: string;
    markup: number;
}
export interface RateSeason {
    name: string;
    dateFrom: string;
    dateTo: string;
    multiplier: number;
}
export interface CancellationPolicy {
    daysBeforeArrival: number;
    chargePct: number;
    note?: string;
}
export interface InclusionTag {
    label: string;
    included: boolean;
}
export interface AdditionalProduct {
    name: string;
    unit: string;
    currency: string;
    fitRate: number;
    gitRate: number;
}
export interface PartnerGroup {
    id: string;
    name: string;
    color: string;
    description: string;
    baseCommPct: number;
    payTermsDays: number;
    creditLimitNpr: number;
    code: string;
}
export declare class Vendor {
    id: string;
    categoryId: string;
    category: VendorCategory;
    partnerGroupId: string | null;
    partnerGroupName: string | null;
    name: string;
    code: string;
    contactPerson: string | null;
    position: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    city: string | null;
    address: string | null;
    starRating: number | null;
    vatPan: string | null;
    tdsApplicable: boolean;
    tdsRateOverride: number | null;
    financialPolicyId: string | null;
    financialPolicy: FinancialPolicy | null;
    bankName: string | null;
    accountNumber: string | null;
    contractStart: string | null;
    contractEnd: string | null;
    paymentTerms: string | null;
    currency: string;
    internalRating: number | null;
    roomTypeRates: RoomTypeRate[] | null;
    mealExtraServices: MealExtraService[] | null;
    childPricing: ChildPricingBracket[] | null;
    marketPricing: MarketPricing[] | null;
    rateSeasons: RateSeason[] | null;
    cancellationPolicy: CancellationPolicy[] | null;
    inclusionTags: InclusionTag[] | null;
    singleSupplementPct: number | null;
    extraBedRate: number | null;
    focEveryNRooms: number | null;
    additionalProducts: AdditionalProduct[] | null;
    docPanVat: string | null;
    docCompanyReg: string | null;
    docTaxClearance: string | null;
    docMasterAgreement: string | null;
    docBusinessLicense: string | null;
    status: VendorStatus;
    tier: VendorTier;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class VendorPartnerGroup {
    id: string;
    categoryId: string;
    category: VendorCategory;
    name: string;
    color: string | null;
    description: string | null;
    baseCommPct: number;
    payTermsDays: number;
    creditLimitNpr: number;
    code: string | null;
    sortOrder: number;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
