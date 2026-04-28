// services/inventory.service.ts
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
    VendorCategory, RoomType, VehicleType, ProductType,
    MealPlanCode, DestinationCode, WorldAreaCode, SeasonDefinition, PassengerTypeThreshold,
    Unit, PackageBasis, SalesPerson, Agent,
    TransportService,
    VehicleConsultant,
    RoadCaptain,
    GuideRole,
    GuideStaffMember,
    Activity,
} from '../entities/inventory.entity';
import {
    CreateNamedItemDto, UpdateNamedItemDto,
    CreateMealPlanDto, UpdateMealPlanDto,
    CreateDestinationCodeDto, UpdateDestinationCodeDto,
    CreateWorldAreaCodeDto, UpdateWorldAreaCodeDto,
    CreateSeasonDto, UpdateSeasonDto,
    UpsertPassengerThresholdDto,
    CreateSalesPersonDto, UpdateSalesPersonDto,
    CreateAgentDto, UpdateAgentDto,
    UpdateVehicleTypeWithMarkupDto, CreateVehicleTypeWithMarkupDto,
    CreateTransportServiceDto, UpdateTransportServiceDto,
    CreatePersonDto,
    UpdatePersonDto,
    CreateGuideStaffMemberDto,
    UpdateGuideStaffMemberDto,
    CreateActivityDto,
    UpdateActivityDto,
} from '../dto/inventory.dto';

// ── Generic helper for simple name-only lists ─────────────────────────────────
function makeSimpleService<T extends { id: string; name: string; sortOrder: number; isActive: boolean; deletedAt?: Date }>(
    repo: Repository<T>,
    entityLabel: string,
) {
    return {
        findAll: () => repo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } as any }),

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
    };
}

@Injectable()
export class InventoryService {
    constructor(
        @InjectRepository(VendorCategory)         private vendorCatRepo: Repository<VendorCategory>,
        @InjectRepository(RoomType)               private roomTypeRepo: Repository<RoomType>,
        @InjectRepository(VehicleType)            private vehicleTypeRepo: Repository<VehicleType>,
        @InjectRepository(ProductType)            private productTypeRepo: Repository<ProductType>,
        @InjectRepository(MealPlanCode)           private mealPlanRepo: Repository<MealPlanCode>,
        @InjectRepository(DestinationCode)        private destCodeRepo: Repository<DestinationCode>,
        @InjectRepository(WorldAreaCode)          private worldAreaRepo: Repository<WorldAreaCode>,
        @InjectRepository(SeasonDefinition)       private seasonRepo: Repository<SeasonDefinition>,
        @InjectRepository(PassengerTypeThreshold) private paxThresholdRepo: Repository<PassengerTypeThreshold>,
        @InjectRepository(Unit)                   private unitRepo: Repository<Unit>,
        @InjectRepository(PackageBasis)           private packageBasisRepo: Repository<PackageBasis>,
        @InjectRepository(SalesPerson)            private salesPersonRepo: Repository<SalesPerson>,
        @InjectRepository(Agent)                  private agentRepo: Repository<Agent>,
        @InjectRepository(TransportService)       private transportServiceRepo: Repository<TransportService>,
        @InjectRepository(RoadCaptain)        private roadCaptainRepo: Repository<RoadCaptain>,
        @InjectRepository(VehicleConsultant)  private vehicleConsultantRepo: Repository<VehicleConsultant>,
        @InjectRepository(GuideRole)   private guideRoleRepo: Repository<GuideRole>,
        @InjectRepository(GuideStaffMember) private guideStaffRepo: Repository<GuideStaffMember>,
        @InjectRepository(Activity) private activityRepo: Repository<Activity>,
    ) {}

    // ── Simple lists ──────────────────────────────────────────────────────────
    readonly vendorCategories = makeSimpleService(this.vendorCatRepo,   'Vendor category');
    readonly roomTypes        = makeSimpleService(this.roomTypeRepo,     'Room type');
    readonly productTypes     = makeSimpleService(this.productTypeRepo,  'Product type');
    readonly units            = makeSimpleService(this.unitRepo,         'Unit');
    readonly packageBases     = makeSimpleService(this.packageBasisRepo, 'Package basis');

    readonly guideRoles    = makeSimpleService(this.guideRoleRepo,    'Guide role');
    // ── Vehicle Types (extended with markup) ──────────────────────────────────
    getVehicleTypes() {
        return this.vehicleTypeRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createVehicleType(dto: CreateVehicleTypeWithMarkupDto) {
        const count = await this.vehicleTypeRepo.count();
        const item = this.vehicleTypeRepo.create({
            name:              dto.name,
            markupPercentage:  dto.markupPercentage ?? 0,
            minCapacity:       dto.minCapacity ?? null,
            maxCapacity:       dto.maxCapacity ?? null,
            sortOrder:         count,
        });
        return this.vehicleTypeRepo.save(item);
    }

    async updateVehicleType(id: string, dto: UpdateVehicleTypeWithMarkupDto) {
        const item = await this.vehicleTypeRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Vehicle type not found');
        Object.assign(item, dto);
        return this.vehicleTypeRepo.save(item);
    }

    async deleteVehicleType(id: string) {
        const item = await this.vehicleTypeRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Vehicle type not found');
        await this.vehicleTypeRepo.softDelete(id);
    }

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
    getDestinationCodes() { return this.destCodeRepo.find({ order: { sortOrder: 'ASC', code: 'ASC' } }); }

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
    getWorldAreaCodes() { return this.worldAreaRepo.find({ order: { sortOrder: 'ASC' } }); }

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

    async deleteWorldAreaCode(id: string) { await this.worldAreaRepo.softDelete(id); }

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

    async deleteSeason(id: string) { await this.seasonRepo.softDelete(id); }

    // ── Passenger Thresholds ──────────────────────────────────────────────────
    getPassengerThresholds() { return this.paxThresholdRepo.find({ order: { minPax: 'ASC' } }); }

    async upsertPassengerThreshold(dto: UpsertPassengerThresholdDto) {
        const existing = await this.paxThresholdRepo.findOne({ where: { category: dto.category } });
        if (existing) {
            existing.minPax      = dto.minPax;
            existing.maxPax      = dto.maxPax ?? null;
            existing.description = dto.description ?? null;
            return this.paxThresholdRepo.save(existing);
        }
        return this.paxThresholdRepo.save(this.paxThresholdRepo.create({
            category:    dto.category,
            minPax:      dto.minPax,
            maxPax:      dto.maxPax ?? null,
            description: dto.description ?? null,
        }));
    }

    // ── Sales Persons ─────────────────────────────────────────────────────────
    getSalesPersons() {
        return this.salesPersonRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createSalesPerson(dto: CreateSalesPersonDto) {
        const count = await this.salesPersonRepo.count();
        const sp = this.salesPersonRepo.create({
            name:      dto.name,
            email:     dto.email ?? null,
            phone:     dto.phone ?? null,
            imageUrl:     dto.imageUrl     ?? null,
            resourceUrls: dto.resourceUrls ?? [],
            sortOrder: count,
        });
        return this.salesPersonRepo.save(sp);
    }

    async updateSalesPerson(id: string, dto: UpdateSalesPersonDto) {
        const sp = await this.salesPersonRepo.findOne({ where: { id } });
        if (!sp) throw new NotFoundException('Sales person not found');
        Object.assign(sp, dto);
        return this.salesPersonRepo.save(sp);
    }

    async deleteSalesPerson(id: string) {
        const sp = await this.salesPersonRepo.findOne({ where: { id } });
        if (!sp) throw new NotFoundException('Sales person not found');
        await this.salesPersonRepo.softDelete(id);
    }

    // ── Road Captains ─────────────────────────────────────────────────────────────
    getRoadCaptains() {
        return this.roadCaptainRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createRoadCaptain(dto: CreatePersonDto) {
        const count = await this.roadCaptainRepo.count();
        const item = this.roadCaptainRepo.create({
            name:         dto.name,
            email:        dto.email        ?? null,
            phone:        dto.phone        ?? null,
            imageUrl:     dto.imageUrl     ?? null,
            resourceUrls: dto.resourceUrls ?? [],
            sortOrder:    count,
        });
        return this.roadCaptainRepo.save(item);
    }

    async updateRoadCaptain(id: string, dto: UpdatePersonDto) {
        const item = await this.roadCaptainRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Road captain not found');
        Object.assign(item, dto);
        return this.roadCaptainRepo.save(item);
    }

    async deleteRoadCaptain(id: string) {
        const item = await this.roadCaptainRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Road captain not found');
        await this.roadCaptainRepo.softDelete(id);
    }

    // ── Vehicle Consultants ───────────────────────────────────────────────────────
    getVehicleConsultants() {
        return this.vehicleConsultantRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createVehicleConsultant(dto: CreatePersonDto) {
        const count = await this.vehicleConsultantRepo.count();
        const item = this.vehicleConsultantRepo.create({
            name:         dto.name,
            email:        dto.email        ?? null,
            phone:        dto.phone        ?? null,
            imageUrl:     dto.imageUrl     ?? null,
            resourceUrls: dto.resourceUrls ?? [],
            sortOrder:    count,
        });
        return this.vehicleConsultantRepo.save(item);
    }

    async updateVehicleConsultant(id: string, dto: UpdatePersonDto) {
        const item = await this.vehicleConsultantRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Vehicle consultant not found');
        Object.assign(item, dto);
        return this.vehicleConsultantRepo.save(item);
    }

    async deleteVehicleConsultant(id: string) {
        const item = await this.vehicleConsultantRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Vehicle consultant not found');
        await this.vehicleConsultantRepo.softDelete(id);
    }

    // ── Agents ────────────────────────────────────────────────────────────────
    async getAgents() {
        const agents = await this.agentRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });

        // Collect all unique SP UUIDs across both the legacy field and the new array
        const allSpIds = new Set<string>();
        for (const a of agents) {
            if (a.salesPersonId) allSpIds.add(a.salesPersonId);
            for (const id of (a.salesPersonIds ?? [])) allSpIds.add(id);
        }

        if (allSpIds.size === 0) {
            return agents.map(a => ({ ...a, salesPerson: null, salesPersons: [] }));
        }

        const sps    = await this.salesPersonRepo.findByIds([...allSpIds]);
        const spMap  = new Map(sps.map(s => [s.id, s]));

        return agents.map(a => {
            // Prefer the new array; fall back to legacy single id
            const ids = (a.salesPersonIds ?? []).length > 0
                ? a.salesPersonIds
                : a.salesPersonId ? [a.salesPersonId] : [];

            return {
                ...a,
                salesPerson:  ids[0] ? (spMap.get(ids[0]) ?? null) : null,  // legacy — primary
                salesPersons: ids.map(id => spMap.get(id)).filter(Boolean),  // all hydrated
            };
        });
    }

    async createAgent(dto: CreateAgentDto) {
        const count = await this.agentRepo.count();

        // Reconcile salesPersonId / salesPersonIds: keep both in sync
        const salesPersonIds = dto.salesPersonIds
            ?? (dto.salesPersonId ? [dto.salesPersonId] : []);
        const salesPersonId  = salesPersonIds[0] ?? dto.salesPersonId ?? null;

        const agent = this.agentRepo.create({
            name:              dto.name,
            agencyAddress:     dto.agencyAddress     ?? null,
            contactPerson:     dto.contactPerson     ?? null,
            contactNumber:     dto.contactNumber     ?? null,
            emailId:           dto.emailId           ?? null,
            invoicingEmailId:  dto.invoicingEmailId  ?? null,
            invoicingCurrency: dto.invoicingCurrency ?? dto.currency ?? 'USD',
            currency:          dto.currency          ?? dto.invoicingCurrency ?? 'USD',
            markupPct:         dto.markupPct         ?? 0,
            pricingType:       dto.pricingType       ?? 'default',   // ← NEW
            creditFacility:    dto.creditFacility    ?? false,
            creditTerms:       dto.creditTerms       ?? null,
            invoicingTerms:    dto.invoicingTerms    ?? null,
            paymentTerms:      dto.paymentTerms      ?? null,
            invoicingCompany:  dto.invoicingCompany  ?? null,
            salesPersonId,                                            // legacy
            salesPersonIds,                                           // ← NEW
            logoUrl:           dto.logoUrl           ?? null,
            sortOrder:         count,
        });
        return this.agentRepo.save(agent);
    }

    async updateAgent(id: string, dto: UpdateAgentDto) {
        const agent = await this.agentRepo.findOne({ where: { id } });
        if (!agent) throw new NotFoundException('Agent not found');

        // Keep invoicingCurrency ↔ currency in sync
        if (dto.invoicingCurrency && !dto.currency) dto.currency = dto.invoicingCurrency;
        if (dto.currency && !dto.invoicingCurrency) dto.invoicingCurrency = dto.currency;

        // Keep salesPersonId ↔ salesPersonIds in sync
        if (dto.salesPersonIds !== undefined) {
            dto.salesPersonId = dto.salesPersonIds[0] ?? null;
        } else if (dto.salesPersonId !== undefined) {
            dto.salesPersonIds = dto.salesPersonId ? [dto.salesPersonId] : [];
        }

        Object.assign(agent, dto);
        return this.agentRepo.save(agent);
    }

    async deleteAgent(id: string) {
        const agent = await this.agentRepo.findOne({ where: { id } });
        if (!agent) throw new NotFoundException('Agent not found');
        await this.agentRepo.softDelete(id);
    }

    // ── Transport Services ────────────────────────────────────────────────────
    getTransportServices() {
        return this.transportServiceRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createTransportService(dto: CreateTransportServiceDto) {
        const count = await this.transportServiceRepo.count();
        const item = this.transportServiceRepo.create({ ...dto, sortOrder: count });
        return this.transportServiceRepo.save(item);
    }

    async updateTransportService(id: string, dto: UpdateTransportServiceDto) {
        const item = await this.transportServiceRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Transport service not found');
        Object.assign(item, dto);
        return this.transportServiceRepo.save(item);
    }

    async deleteTransportService(id: string) {
        const item = await this.transportServiceRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Transport service not found');
        await this.transportServiceRepo.softDelete(id);
    }

    // ── Guide Staff Members ───────────────────────────────────────────────────────
    getGuideStaffMembers() {
        return this.guideStaffRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createGuideStaffMember(dto: CreateGuideStaffMemberDto) {
        const count = await this.guideStaffRepo.count();
        const item = this.guideStaffRepo.create({
            guideName:     dto.guideName,
            contactNumber: dto.contactNumber ?? null,
            email:         dto.email         ?? null,
            panNo:         dto.panNo         ?? null,
            bankName:      dto.bankName      ?? null,
            bankNumber:    dto.bankNumber    ?? null,
            bankBranch:    dto.bankBranch    ?? null,
            serviceIds:    dto.serviceIds    ?? [],
            roleId:        dto.roleId        ?? null,
            roleName:      dto.roleName      ?? null,
            licenses:      (dto.licenses ?? []).map(l => ({
                ...l,
                id: l.id ?? Math.random().toString(36).slice(2),
            })),
            resources:     dto.resources     ?? [],
            sortOrder:     count,
        });
        return this.guideStaffRepo.save(item);
    }

    async updateGuideStaffMember(id: string, dto: UpdateGuideStaffMemberDto) {
        const item = await this.guideStaffRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Guide staff member not found');

        const { licenses, resources, ...rest } = dto;
        Object.assign(item, rest);

        if (licenses !== undefined) {
            item.licenses = licenses.map(l => ({
                ...l,
                id: l.id ?? Math.random().toString(36).slice(2),
            }));
        }
        if (resources !== undefined) {
            item.resources = [...resources];
        }

        return this.guideStaffRepo.save(item);
    }
    async deleteGuideStaffMember(id: string) {
        const item = await this.guideStaffRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Guide staff member not found');
        await this.guideStaffRepo.softDelete(id);
    }

    // ── Activities ────────────────────────────────────────────────────────────────
    getActivities() {
        return this.activityRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createActivity(dto: CreateActivityDto) {
        const count = await this.activityRepo.count();
        const item = this.activityRepo.create({
            productName:  dto.productName,
            description:  dto.description ?? null,
            sortOrder:    count,
        });
        return this.activityRepo.save(item);
    }

    async updateActivity(id: string, dto: UpdateActivityDto) {
        const item = await this.activityRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Activity not found');
        Object.assign(item, dto);
        return this.activityRepo.save(item);
    }

    async deleteActivity(id: string) {
        const item = await this.activityRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Activity not found');
        await this.activityRepo.softDelete(id);
    }
}