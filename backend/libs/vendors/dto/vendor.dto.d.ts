export declare class CreateVendorDto {
    categoryId: string;
    partnerGroupId?: string;
    partnerGroupName?: string;
    name: string;
    contactPerson?: string;
    position?: string;
    phone?: string;
    whatsapp?: string;
    email?: string;
    city?: string;
    address?: string;
    starRating?: number;
    vatPan?: string;
    tdsApplicable?: boolean;
    tdsRateOverride?: number;
    bankName?: string;
    accountNumber?: string;
    contractStart?: string;
    contractEnd?: string;
    paymentTerms?: string;
    currency?: string;
    internalRating?: number;
    roomTypeRates?: any[];
    mealExtraServices?: any[];
    childPricing?: any[];
    marketPricing?: any[];
    rateSeasons?: any[];
    cancellationPolicy?: any[];
    inclusionTags?: any[];
    singleSupplementPct?: number;
    extraBedRate?: number;
    focEveryNRooms?: number;
    additionalProducts?: any[];
    docPanVat?: string;
    docCompanyReg?: string;
    docTaxClearance?: string;
    docMasterAgreement?: string;
    docBusinessLicense?: string;
    status?: string;
    tier?: string;
    notes?: string;
}
declare const UpdateVendorDto_base: import("@nestjs/common").Type<Partial<CreateVendorDto>>;
export declare class UpdateVendorDto extends UpdateVendorDto_base {
}
export declare class VendorQueryDto {
    search?: string;
    categoryId?: string;
    status?: string;
    tier?: string;
}
export {};
