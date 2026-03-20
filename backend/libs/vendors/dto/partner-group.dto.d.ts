export declare class CreatePartnerGroupDto {
    categoryId: string;
    name: string;
    color?: string;
    description?: string;
    baseCommPct?: number;
    payTermsDays?: number;
    creditLimitNpr?: number;
    code?: string;
}
declare const UpdatePartnerGroupDto_base: import("@nestjs/common").Type<Partial<CreatePartnerGroupDto>>;
export declare class UpdatePartnerGroupDto extends UpdatePartnerGroupDto_base {
}
export {};
