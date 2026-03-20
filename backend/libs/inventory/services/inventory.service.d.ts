import { Repository } from 'typeorm';
import { VendorCategory, RoomType, VehicleType, PermitType, ProductType, MealPlanCode, DestinationCode, WorldAreaCode, SeasonDefinition, PassengerTypeThreshold } from '../entities/inventory.entity';
import { CreateNamedItemDto, UpdateNamedItemDto, CreateMealPlanDto, UpdateMealPlanDto, CreateDestinationCodeDto, UpdateDestinationCodeDto, CreateWorldAreaCodeDto, UpdateWorldAreaCodeDto, CreateSeasonDto, UpdateSeasonDto, UpsertPassengerThresholdDto } from '../dto/inventory.dto';
export declare class InventoryService {
    private vendorCatRepo;
    private roomTypeRepo;
    private vehicleTypeRepo;
    private permitTypeRepo;
    private productTypeRepo;
    private mealPlanRepo;
    private destCodeRepo;
    private worldAreaRepo;
    private seasonRepo;
    private paxThresholdRepo;
    constructor(vendorCatRepo: Repository<VendorCategory>, roomTypeRepo: Repository<RoomType>, vehicleTypeRepo: Repository<VehicleType>, permitTypeRepo: Repository<PermitType>, productTypeRepo: Repository<ProductType>, mealPlanRepo: Repository<MealPlanCode>, destCodeRepo: Repository<DestinationCode>, worldAreaRepo: Repository<WorldAreaCode>, seasonRepo: Repository<SeasonDefinition>, paxThresholdRepo: Repository<PassengerTypeThreshold>);
    readonly vendorCategories: {
        findAll: () => Promise<VendorCategory[]>;
        create(dto: CreateNamedItemDto): Promise<VendorCategory>;
        update(id: string, dto: UpdateNamedItemDto): Promise<VendorCategory>;
        remove(id: string): Promise<void>;
        reorder(ids: string[]): Promise<void>;
    };
    readonly roomTypes: {
        findAll: () => Promise<RoomType[]>;
        create(dto: CreateNamedItemDto): Promise<RoomType>;
        update(id: string, dto: UpdateNamedItemDto): Promise<RoomType>;
        remove(id: string): Promise<void>;
        reorder(ids: string[]): Promise<void>;
    };
    readonly vehicleTypes: {
        findAll: () => Promise<VehicleType[]>;
        create(dto: CreateNamedItemDto): Promise<VehicleType>;
        update(id: string, dto: UpdateNamedItemDto): Promise<VehicleType>;
        remove(id: string): Promise<void>;
        reorder(ids: string[]): Promise<void>;
    };
    readonly permitTypes: {
        findAll: () => Promise<PermitType[]>;
        create(dto: CreateNamedItemDto): Promise<PermitType>;
        update(id: string, dto: UpdateNamedItemDto): Promise<PermitType>;
        remove(id: string): Promise<void>;
        reorder(ids: string[]): Promise<void>;
    };
    readonly productTypes: {
        findAll: () => Promise<ProductType[]>;
        create(dto: CreateNamedItemDto): Promise<ProductType>;
        update(id: string, dto: UpdateNamedItemDto): Promise<ProductType>;
        remove(id: string): Promise<void>;
        reorder(ids: string[]): Promise<void>;
    };
    getMealPlans(): Promise<MealPlanCode[]>;
    createMealPlan(dto: CreateMealPlanDto): Promise<MealPlanCode>;
    updateMealPlan(id: string, dto: UpdateMealPlanDto): Promise<MealPlanCode>;
    deleteMealPlan(id: string): Promise<void>;
    getDestinationCodes(): Promise<DestinationCode[]>;
    createDestinationCode(dto: CreateDestinationCodeDto): Promise<DestinationCode>;
    updateDestinationCode(id: string, dto: UpdateDestinationCodeDto): Promise<DestinationCode>;
    deleteDestinationCode(id: string): Promise<void>;
    getWorldAreaCodes(): Promise<WorldAreaCode[]>;
    createWorldAreaCode(dto: CreateWorldAreaCodeDto): Promise<WorldAreaCode>;
    updateWorldAreaCode(id: string, dto: UpdateWorldAreaCodeDto): Promise<WorldAreaCode>;
    deleteWorldAreaCode(id: string): Promise<void>;
    reorderWorldAreaCodes(ids: string[]): Promise<void>;
    getSeasons(): Promise<SeasonDefinition[]>;
    createSeason(dto: CreateSeasonDto): Promise<SeasonDefinition>;
    updateSeason(id: string, dto: UpdateSeasonDto): Promise<SeasonDefinition>;
    deleteSeason(id: string): Promise<void>;
    getPassengerThresholds(): Promise<PassengerTypeThreshold[]>;
    upsertPassengerThreshold(dto: UpsertPassengerThresholdDto): Promise<PassengerTypeThreshold>;
}
