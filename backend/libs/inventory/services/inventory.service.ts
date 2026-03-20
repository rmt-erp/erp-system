// services/inventory.service.ts
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
    VendorCategory, RoomType, VehicleType, PermitType, ProductType,
    MealPlanCode, DestinationCode, WorldAreaCode, SeasonDefinition, PassengerTypeThreshold,
} from '../entities/inventory.entity';
import {
    CreateNamedItemDto, UpdateNamedItemDto,
    CreateMealPlanDto, UpdateMealPlanDto,
    CreateDestinationCodeDto, UpdateDestinationCodeDto,
    CreateWorldAreaCodeDto, UpdateWorldAreaCodeDto,
    CreateSeasonDto, UpdateSeasonDto,
    UpsertPassengerThresholdDto,
} from '../dto/inventory.dto';

// ── Generic helper for simple name-only lists ─────────────────────────────────
function makeSimpleService<T extends {
    id: string;
    name: string;
    sortOrder: number;
    isActive: boolean;
    deletedAt?: Date;
}>(repo: Repository<T>, entityLabel: string) {
    return {
        findAll: () =>
            repo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } as any }),

        async create(dto: CreateNamedItemDto): Promise<T> {
            const count = await repo.count();
            const item = repo.create({ ...dto, sortOrder: count } as any);
            return repo.save(item as any);
        },

        async update(id: string, dto: UpdateNamedItemDto): Promise<T> {
            const item = await repo.findOne({ where: { id } as any });
            if (!item) throw new NotFoundException(`${entityLabel} not found`);
            Object.assign(item, dto);
            return repo.save(item as any);
        },

        async remove(id: string): Promise<void> {
            const item = await repo.findOne({ where: { id } as any });
            if (!item) throw new NotFoundException(`${entityLabel} not found`);
            await repo.softDelete(id);
        },

        /**
         * Reorder — receives the full ordered list of IDs from the frontend
         * after a drag-and-drop and maps each position to its new sortOrder.
         * Runs in parallel — no transaction needed since sortOrder conflicts
         * are resolved by the final saved state.
         */
        async reorder(ids: string[]): Promise<void> {
            await Promise.all(
                ids.map((id, index) =>
                    repo.update(id as any, { sortOrder: index } as any),
                ),
            );
        },
    };
}

@Injectable()
export class InventoryService {
    constructor(
        @InjectRepository(VendorCategory)   private vendorCatRepo:    Repository<VendorCategory>,
        @InjectRepository(RoomType)         private roomTypeRepo:      Repository<RoomType>,
        @InjectRepository(VehicleType)      private vehicleTypeRepo:   Repository<VehicleType>,
        @InjectRepository(PermitType)       private permitTypeRepo:    Repository<PermitType>,
        @InjectRepository(ProductType)      private productTypeRepo:   Repository<ProductType>,
        @InjectRepository(MealPlanCode)     private mealPlanRepo:      Repository<MealPlanCode>,
        @InjectRepository(DestinationCode)  private destCodeRepo:      Repository<DestinationCode>,
        @InjectRepository(WorldAreaCode)    private worldAreaRepo:      Repository<WorldAreaCode>,
        @InjectRepository(SeasonDefinition) private seasonRepo:        Repository<SeasonDefinition>,
        @InjectRepository(PassengerTypeThreshold) private paxThresholdRepo: Repository<PassengerTypeThreshold>,
    ) {}

    // ── Simple lists ──────────────────────────────────────────────────────────
    readonly vendorCategories = makeSimpleService(this.vendorCatRepo,    'Vendor category');
    readonly roomTypes        = makeSimpleService(this.roomTypeRepo,      'Room type');
    readonly vehicleTypes     = makeSimpleService(this.vehicleTypeRepo,   'Vehicle type');
    readonly permitTypes      = makeSimpleService(this.permitTypeRepo,    'Permit type');
    readonly productTypes     = makeSimpleService(this.productTypeRepo,   'Product type');

    // ── Meal Plans ────────────────────────────────────────────────────────────
    getMealPlans() { return this.mealPlanRepo.find({ order: { sortOrder: 'ASC' } }); }

    async createMealPlan(dto: CreateMealPlanDto) {
        const exists = await this.mealPlanRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt) throw new ConflictException(`Code ${dto.code} already exists`);
        const count = await this.mealPlanRepo.count();
        const item = this.mealPlanRepo.create({ ...dto, sortOrder: count });
        return this.mealPlanRepo.save(item);
    }

    async updateMealPlan(id: string, dto: UpdateMealPlanDto) {
        const item = await this.mealPlanRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Meal plan not found');
        Object.assign(item, dto);
        return this.mealPlanRepo.save(item);
    }

    async deleteMealPlan(id: string) {
        const item = await this.mealPlanRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Meal plan not found');
        await this.mealPlanRepo.softDelete(id);
    }

    // ── Destination Codes ─────────────────────────────────────────────────────
    getDestinationCodes() {
        return this.destCodeRepo.find({ order: { sortOrder: 'ASC', code: 'ASC' } });
    }

    async createDestinationCode(dto: CreateDestinationCodeDto) {
        const exists = await this.destCodeRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt) throw new ConflictException(`Code ${dto.code} already exists`);
        const count = await this.destCodeRepo.count();
        return this.destCodeRepo.save(this.destCodeRepo.create({ ...dto, sortOrder: count }));
    }

    async updateDestinationCode(id: string, dto: UpdateDestinationCodeDto) {
        const item = await this.destCodeRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Destination code not found');
        Object.assign(item, dto);
        return this.destCodeRepo.save(item);
    }

    async deleteDestinationCode(id: string) {
        const item = await this.destCodeRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Destination code not found');
        await this.destCodeRepo.softDelete(id);
    }

    // ── World Area Codes ──────────────────────────────────────────────────────
    getWorldAreaCodes() {
        return this.worldAreaRepo.find({ order: { sortOrder: 'ASC' } });
    }

    async createWorldAreaCode(dto: CreateWorldAreaCodeDto) {
        const exists = await this.worldAreaRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt) throw new ConflictException(`Code ${dto.code} already exists`);
        const count = await this.worldAreaRepo.count();
        return this.worldAreaRepo.save(this.worldAreaRepo.create({ ...dto, sortOrder: count }));
    }

    async updateWorldAreaCode(id: string, dto: UpdateWorldAreaCodeDto) {
        const item = await this.worldAreaRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('World area code not found');
        Object.assign(item, dto);
        return this.worldAreaRepo.save(item);
    }

    async deleteWorldAreaCode(id: string) {
        await this.worldAreaRepo.softDelete(id);
    }

    async reorderWorldAreaCodes(ids: string[]): Promise<void> {
        await Promise.all(
            ids.map((id, index) => this.worldAreaRepo.update(id, { sortOrder: index })),
        );
    }

    // ── Season Definitions ────────────────────────────────────────────────────
    getSeasons() { return this.seasonRepo.find({ order: { sortOrder: 'ASC' } }); }

    async createSeason(dto: CreateSeasonDto) {
        const count = await this.seasonRepo.count();
        return this.seasonRepo.save(this.seasonRepo.create({ ...dto, sortOrder: count }));
    }

    async updateSeason(id: string, dto: UpdateSeasonDto) {
        const item = await this.seasonRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Season not found');
        Object.assign(item, dto);
        return this.seasonRepo.save(item);
    }

    async deleteSeason(id: string) {
        await this.seasonRepo.softDelete(id);
    }

    // ── Passenger Thresholds ──────────────────────────────────────────────────
    getPassengerThresholds() {
        return this.paxThresholdRepo.find({ order: { minPax: 'ASC' } });
    }

    async upsertPassengerThreshold(dto: UpsertPassengerThresholdDto) {
        const existing = await this.paxThresholdRepo.findOne({ where: { category: dto.category } });
        if (existing) {
            existing.minPax      = dto.minPax;
            existing.maxPax      = dto.maxPax ?? null;
            existing.description = dto.description ?? null;
            return this.paxThresholdRepo.save(existing);
        }
        return this.paxThresholdRepo.save(
            this.paxThresholdRepo.create({
                category:    dto.category,
                minPax:      dto.minPax,
                maxPax:      dto.maxPax ?? null,
                description: dto.description ?? null,
            }),
        );
    }
}