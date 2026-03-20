"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const inventory_entity_1 = require("../entities/inventory.entity");
function makeSimpleService(repo, entityLabel) {
    return {
        findAll: () => repo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } }),
        async create(dto) {
            const count = await repo.count();
            const item = repo.create({ ...dto, sortOrder: count });
            return repo.save(item);
        },
        async update(id, dto) {
            const item = await repo.findOne({ where: { id } });
            if (!item)
                throw new common_1.NotFoundException(`${entityLabel} not found`);
            Object.assign(item, dto);
            return repo.save(item);
        },
        async remove(id) {
            const item = await repo.findOne({ where: { id } });
            if (!item)
                throw new common_1.NotFoundException(`${entityLabel} not found`);
            await repo.softDelete(id);
        },
        async reorder(ids) {
            await Promise.all(ids.map((id, index) => repo.update(id, { sortOrder: index })));
        },
    };
}
let InventoryService = class InventoryService {
    constructor(vendorCatRepo, roomTypeRepo, vehicleTypeRepo, permitTypeRepo, productTypeRepo, mealPlanRepo, destCodeRepo, worldAreaRepo, seasonRepo, paxThresholdRepo) {
        this.vendorCatRepo = vendorCatRepo;
        this.roomTypeRepo = roomTypeRepo;
        this.vehicleTypeRepo = vehicleTypeRepo;
        this.permitTypeRepo = permitTypeRepo;
        this.productTypeRepo = productTypeRepo;
        this.mealPlanRepo = mealPlanRepo;
        this.destCodeRepo = destCodeRepo;
        this.worldAreaRepo = worldAreaRepo;
        this.seasonRepo = seasonRepo;
        this.paxThresholdRepo = paxThresholdRepo;
        this.vendorCategories = makeSimpleService(this.vendorCatRepo, 'Vendor category');
        this.roomTypes = makeSimpleService(this.roomTypeRepo, 'Room type');
        this.vehicleTypes = makeSimpleService(this.vehicleTypeRepo, 'Vehicle type');
        this.permitTypes = makeSimpleService(this.permitTypeRepo, 'Permit type');
        this.productTypes = makeSimpleService(this.productTypeRepo, 'Product type');
    }
    getMealPlans() { return this.mealPlanRepo.find({ order: { sortOrder: 'ASC' } }); }
    async createMealPlan(dto) {
        const exists = await this.mealPlanRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt)
            throw new common_1.ConflictException(`Code ${dto.code} already exists`);
        const count = await this.mealPlanRepo.count();
        const item = this.mealPlanRepo.create({ ...dto, sortOrder: count });
        return this.mealPlanRepo.save(item);
    }
    async updateMealPlan(id, dto) {
        const item = await this.mealPlanRepo.findOne({ where: { id } });
        if (!item)
            throw new common_1.NotFoundException('Meal plan not found');
        Object.assign(item, dto);
        return this.mealPlanRepo.save(item);
    }
    async deleteMealPlan(id) {
        const item = await this.mealPlanRepo.findOne({ where: { id } });
        if (!item)
            throw new common_1.NotFoundException('Meal plan not found');
        await this.mealPlanRepo.softDelete(id);
    }
    getDestinationCodes() {
        return this.destCodeRepo.find({ order: { sortOrder: 'ASC', code: 'ASC' } });
    }
    async createDestinationCode(dto) {
        const exists = await this.destCodeRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt)
            throw new common_1.ConflictException(`Code ${dto.code} already exists`);
        const count = await this.destCodeRepo.count();
        return this.destCodeRepo.save(this.destCodeRepo.create({ ...dto, sortOrder: count }));
    }
    async updateDestinationCode(id, dto) {
        const item = await this.destCodeRepo.findOne({ where: { id } });
        if (!item)
            throw new common_1.NotFoundException('Destination code not found');
        Object.assign(item, dto);
        return this.destCodeRepo.save(item);
    }
    async deleteDestinationCode(id) {
        const item = await this.destCodeRepo.findOne({ where: { id } });
        if (!item)
            throw new common_1.NotFoundException('Destination code not found');
        await this.destCodeRepo.softDelete(id);
    }
    getWorldAreaCodes() {
        return this.worldAreaRepo.find({ order: { sortOrder: 'ASC' } });
    }
    async createWorldAreaCode(dto) {
        const exists = await this.worldAreaRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt)
            throw new common_1.ConflictException(`Code ${dto.code} already exists`);
        const count = await this.worldAreaRepo.count();
        return this.worldAreaRepo.save(this.worldAreaRepo.create({ ...dto, sortOrder: count }));
    }
    async updateWorldAreaCode(id, dto) {
        const item = await this.worldAreaRepo.findOne({ where: { id } });
        if (!item)
            throw new common_1.NotFoundException('World area code not found');
        Object.assign(item, dto);
        return this.worldAreaRepo.save(item);
    }
    async deleteWorldAreaCode(id) {
        await this.worldAreaRepo.softDelete(id);
    }
    async reorderWorldAreaCodes(ids) {
        await Promise.all(ids.map((id, index) => this.worldAreaRepo.update(id, { sortOrder: index })));
    }
    getSeasons() { return this.seasonRepo.find({ order: { sortOrder: 'ASC' } }); }
    async createSeason(dto) {
        const count = await this.seasonRepo.count();
        return this.seasonRepo.save(this.seasonRepo.create({ ...dto, sortOrder: count }));
    }
    async updateSeason(id, dto) {
        const item = await this.seasonRepo.findOne({ where: { id } });
        if (!item)
            throw new common_1.NotFoundException('Season not found');
        Object.assign(item, dto);
        return this.seasonRepo.save(item);
    }
    async deleteSeason(id) {
        await this.seasonRepo.softDelete(id);
    }
    getPassengerThresholds() {
        return this.paxThresholdRepo.find({ order: { minPax: 'ASC' } });
    }
    async upsertPassengerThreshold(dto) {
        const existing = await this.paxThresholdRepo.findOne({ where: { category: dto.category } });
        if (existing) {
            existing.minPax = dto.minPax;
            existing.maxPax = dto.maxPax ?? null;
            existing.description = dto.description ?? null;
            return this.paxThresholdRepo.save(existing);
        }
        return this.paxThresholdRepo.save(this.paxThresholdRepo.create({
            category: dto.category,
            minPax: dto.minPax,
            maxPax: dto.maxPax ?? null,
            description: dto.description ?? null,
        }));
    }
};
exports.InventoryService = InventoryService;
exports.InventoryService = InventoryService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(inventory_entity_1.VendorCategory)),
    __param(1, (0, typeorm_1.InjectRepository)(inventory_entity_1.RoomType)),
    __param(2, (0, typeorm_1.InjectRepository)(inventory_entity_1.VehicleType)),
    __param(3, (0, typeorm_1.InjectRepository)(inventory_entity_1.PermitType)),
    __param(4, (0, typeorm_1.InjectRepository)(inventory_entity_1.ProductType)),
    __param(5, (0, typeorm_1.InjectRepository)(inventory_entity_1.MealPlanCode)),
    __param(6, (0, typeorm_1.InjectRepository)(inventory_entity_1.DestinationCode)),
    __param(7, (0, typeorm_1.InjectRepository)(inventory_entity_1.WorldAreaCode)),
    __param(8, (0, typeorm_1.InjectRepository)(inventory_entity_1.SeasonDefinition)),
    __param(9, (0, typeorm_1.InjectRepository)(inventory_entity_1.PassengerTypeThreshold)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], InventoryService);
//# sourceMappingURL=inventory.service.js.map