export declare class CreateNamedItemDto {
    name: string;
}
export declare class UpdateNamedItemDto {
    name?: string;
    isActive?: boolean;
    sortOrder?: number;
}
export declare class ReorderItemsDto {
    ids: string[];
}
export declare class CreateMealPlanDto {
    code: string;
    name: string;
}
export declare class UpdateMealPlanDto {
    name?: string;
    isActive?: boolean;
    sortOrder?: number;
}
export declare class CreateDestinationCodeDto {
    code: string;
    name: string;
    type?: string;
}
export declare class UpdateDestinationCodeDto {
    name?: string;
    type?: string;
    isActive?: boolean;
    sortOrder?: number;
}
export declare class CreateWorldAreaCodeDto {
    code: string;
    name: string;
}
export declare class UpdateWorldAreaCodeDto {
    name?: string;
    isActive?: boolean;
    sortOrder?: number;
}
export declare class CreateSeasonDto {
    name: string;
    months?: string;
    rateMultiplier: number;
}
export declare class UpdateSeasonDto {
    name?: string;
    months?: string;
    rateMultiplier?: number;
    isActive?: boolean;
    sortOrder?: number;
}
export declare class UpsertPassengerThresholdDto {
    category: string;
    minPax: number;
    maxPax?: number;
    description?: string;
}
