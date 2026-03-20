export declare class VendorCategory {
    id: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class RoomType {
    id: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class VehicleType {
    id: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class PermitType {
    id: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class ProductType {
    id: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class MealPlanCode {
    id: string;
    code: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class DestinationCode {
    id: string;
    code: string;
    name: string;
    type: string | null;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class WorldAreaCode {
    id: string;
    code: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class SeasonDefinition {
    id: string;
    name: string;
    months: string | null;
    rateMultiplier: number;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date;
}
export declare class PassengerTypeThreshold {
    id: string;
    category: string;
    minPax: number;
    maxPax: number | null;
    description: string | null;
    createdAt: Date;
    updatedAt: Date;
}
