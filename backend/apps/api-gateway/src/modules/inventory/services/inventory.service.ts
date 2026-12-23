// services/inventory.service.ts
import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as XLSX from 'xlsx';
import { computeExpiryAlerts } from '../utils/inhouse-vehicle-expiry';
import {
    VendorCategory, RoomType, VehicleType, ProductType,
    MealPlanCode, DestinationCode, WorldAreaCode, SeasonDefinition, PassengerTypeThreshold,
    Unit, PackageBasis, SalesPerson, Agent,
    TransportService,
    VehicleConsultant,
    RoadCaptain,
    InhouseVehicle,
    GuideRole,
    GuideStaffMember,
    Activity,
    AirportSector,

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
    CreateInhouseVehicleDto,
    UpdateInhouseVehicleDto,
    CreateGuideStaffMemberDto,
    UpdateGuideStaffMemberDto,
    CreateActivityDto,
    UpdateActivityDto,
    CreateAirportSectorDto,
    UpdateAirportSectorDto,
    CreateRoomTypeDto,
    UpdateRoomTypeDto,
    CreateGuideRoleDto,
    UpdateGuideRoleDto,
} from '../dto/inventory.dto';

// ── Import result shape ───────────────────────────────────────────────────────

export interface ImportResult {
    created: number;
    updated: number;
    skipped: number;
    errors: string[];
}

// ── Spreadsheet parser ────────────────────────────────────────────────────────

function parseSpreadsheet(buffer: Buffer): Record<string, any>[] {
    try {
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        const sheet    = workbook.Sheets[workbook.SheetNames[0]];
        return XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
            defval: '',
            raw:    false, // keep everything as strings so we can parseFloat
        });
    } catch {
        throw new BadRequestException(
            'Could not parse the uploaded file. Please upload a valid Excel (.xlsx, .xls) or CSV file.',
        );
    }
}

/**
 * Try to locate a column by a list of candidate names.
 * Matching is case-insensitive and strips internal whitespace.
 */
function findCol(row: Record<string, any>, candidates: string[]): string | undefined {
    const normalise = (s: string) => s.toLowerCase().replace(/\s+/g, '');
    const lower     = candidates.map(normalise);

    for (const key of Object.keys(row)) {
        if (lower.includes(normalise(key))) {
            const v = row[key];
            return v != null && String(v).trim() !== '' ? String(v).trim() : undefined;
        }
    }
    return undefined;
}

// ── Generic helper for simple name-only lists ─────────────────────────────────

function makeSimpleService<T extends { id: string; name: string; sortOrder: number; isActive: boolean; deletedAt?: Date }>(
    repo: Repository<T>,
    entityLabel: string,
) {
    return {
        findAll: () => repo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } as any }),

        async create(dto: CreateNamedItemDto): Promise<T> {
            const count = await repo.count();
            const item  = repo.create({ ...dto, sortOrder: count } as any);
            return repo.save(item as any);
        },

        async update(id: string, dto: UpdateNamedItemDto): Promise<T> {
            const item = await repo.findOne({ where: { id } as any });
            if (!item) throw new NotFoundException(`${entityLabel} not found`);
            Object.assign(item, dto);
            return repo.save(item as any);
        },

        /**
         * Use softRemove(entity) instead of softDelete(id).
         * softDelete() goes through the QueryBuilder path and does NOT fire
         * TypeORM subscriber hooks (afterSoftRemove). softRemove() uses the
         * entity-manager path and DOES fire the hook, which is what
         * AuditLogSubscriber listens to for logging DELETE actions.
         */
        async remove(id: string): Promise<void> {
            const item = await repo.findOne({ where: { id } as any });
            if (!item) throw new NotFoundException(`${entityLabel} not found`);
            await repo.softRemove(item as any);
        },
    };
}

// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class InventoryService {
    constructor(
        @InjectRepository(VendorCategory)         private vendorCatRepo:          Repository<VendorCategory>,
        @InjectRepository(RoomType)               private roomTypeRepo:            Repository<RoomType>,
        @InjectRepository(VehicleType)            private vehicleTypeRepo:         Repository<VehicleType>,
        @InjectRepository(ProductType)            private productTypeRepo:         Repository<ProductType>,
        @InjectRepository(MealPlanCode)           private mealPlanRepo:            Repository<MealPlanCode>,
        @InjectRepository(DestinationCode)        private destCodeRepo:            Repository<DestinationCode>,
        @InjectRepository(WorldAreaCode)          private worldAreaRepo:           Repository<WorldAreaCode>,
        @InjectRepository(SeasonDefinition)       private seasonRepo:              Repository<SeasonDefinition>,
        @InjectRepository(PassengerTypeThreshold) private paxThresholdRepo:        Repository<PassengerTypeThreshold>,
        @InjectRepository(Unit)                   private unitRepo:                Repository<Unit>,
        @InjectRepository(PackageBasis)           private packageBasisRepo:        Repository<PackageBasis>,
        @InjectRepository(SalesPerson)            private salesPersonRepo:         Repository<SalesPerson>,
        @InjectRepository(Agent)                  private agentRepo:               Repository<Agent>,
        @InjectRepository(TransportService)       private transportServiceRepo:    Repository<TransportService>,
        @InjectRepository(RoadCaptain)            private roadCaptainRepo:         Repository<RoadCaptain>,
        @InjectRepository(InhouseVehicle)         private inhouseVehicleRepo:      Repository<InhouseVehicle>,
        @InjectRepository(VehicleConsultant)      private vehicleConsultantRepo:   Repository<VehicleConsultant>,
        @InjectRepository(GuideRole)              private guideRoleRepo:           Repository<GuideRole>,
        @InjectRepository(GuideStaffMember)       private guideStaffRepo:          Repository<GuideStaffMember>,
        @InjectRepository(Activity)               private activityRepo:            Repository<Activity>,
        @InjectRepository(AirportSector)          private airportSectorRepo:       Repository<AirportSector>,
    ) {}

    // ── Simple lists ──────────────────────────────────────────────────────────
    readonly vendorCategories = makeSimpleService(this.vendorCatRepo,   'Vendor category');
    // readonly roomTypes        = makeSimpleService(this.roomTypeRepo,     'Room type');
    readonly productTypes     = makeSimpleService(this.productTypeRepo,  'Product type');
    readonly units            = makeSimpleService(this.unitRepo,         'Unit');
    readonly packageBases     = makeSimpleService(this.packageBasisRepo, 'Package basis');

    getRoomTypes() {
        return this.roomTypeRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createRoomType(dto: CreateRoomTypeDto) {
        const count = await this.roomTypeRepo.count();
        const item  = this.roomTypeRepo.create({
            name:      dto.name,
            capacity:  dto.capacity ?? null,
            sortOrder: count,
        });
        return this.roomTypeRepo.save(item);
    }

    async updateRoomType(id: string, dto: UpdateRoomTypeDto) {
        const item = await this.roomTypeRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Room type not found');
        Object.assign(item, dto);
        return this.roomTypeRepo.save(item);
    }

    async deleteRoomType(id: string) {
        const item = await this.roomTypeRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Room type not found');
        await this.roomTypeRepo.softRemove(item);
    }

    // ── Guide Roles ───────────────────────────────────────────────────────────────
    getGuideRoles() {
        return this.guideRoleRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createGuideRole(dto: CreateGuideRoleDto) {
        const count = await this.guideRoleRepo.count();
        const item  = this.guideRoleRepo.create({
            name:        dto.name,
            minCapacity: dto.minCapacity ?? null,
            maxCapacity: dto.maxCapacity ?? null,
            sortOrder:   count,
        });
        return this.guideRoleRepo.save(item);
    }

    async updateGuideRole(id: string, dto: UpdateGuideRoleDto) {
        const item = await this.guideRoleRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Guide role not found');
        Object.assign(item, dto);
        return this.guideRoleRepo.save(item);
    }

    async deleteGuideRole(id: string) {
        const item = await this.guideRoleRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Guide role not found');
        await this.guideRoleRepo.softRemove(item);
    }

    // ── Vehicle Types (extended with markup) ──────────────────────────────────

    getVehicleTypes() {
        return this.vehicleTypeRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createVehicleType(dto: CreateVehicleTypeWithMarkupDto) {
        const count = await this.vehicleTypeRepo.count();
        const item  = this.vehicleTypeRepo.create({
            name:             dto.name,
            markupPercentage: dto.markupPercentage ?? 0,
            minCapacity:      dto.minCapacity ?? null,
            maxCapacity:      dto.maxCapacity ?? null,
            sortOrder:        count,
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
        await this.vehicleTypeRepo.softRemove(item);
    }

    async reorderVehicleTypes(items: { id: string; sortOrder: number }[]) {
        const entities = await this.vehicleTypeRepo.findByIds(items.map((i) => i.id));
        const orderMap = new Map(items.map(({ id, sortOrder }) => [id, sortOrder]));
        for (const entity of entities) {
            entity.sortOrder = orderMap.get(entity.id) ?? entity.sortOrder;
        }
        await this.vehicleTypeRepo.save(entities);
        return this.vehicleTypeRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    // ── Meal Plans ────────────────────────────────────────────────────────────

    getMealPlans() { return this.mealPlanRepo.find({ order: { sortOrder: 'ASC' } }); }

    async createMealPlan(dto: CreateMealPlanDto) {
        const exists = await this.mealPlanRepo.findOne({ where: { code: dto.code }, withDeleted: true });
        if (exists && !exists.deletedAt) throw new ConflictException(`Code ${dto.code} already exists`);
        const count = await this.mealPlanRepo.count();
        const item  = this.mealPlanRepo.create({ ...dto, sortOrder: count });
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
        await this.mealPlanRepo.softRemove(item);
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
        await this.destCodeRepo.softRemove(item);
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

    async deleteWorldAreaCode(id: string) {
        const item = await this.worldAreaRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('World area code not found');
        await this.worldAreaRepo.softRemove(item);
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
        const item = await this.seasonRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('Season not found');
        await this.seasonRepo.softRemove(item);
    }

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
            name:         dto.name,
            email:        dto.email        ?? null,
            phone:        dto.phone        ?? null,
            imageUrl:     dto.imageUrl     ?? null,
            resourceUrls: dto.resourceUrls ?? [],
            sortOrder:    count,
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
        await this.salesPersonRepo.softRemove(sp);
    }

    // ── Road Captains ─────────────────────────────────────────────────────────

    getRoadCaptains() {
        return this.roadCaptainRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createRoadCaptain(dto: CreatePersonDto) {
        const count = await this.roadCaptainRepo.count();
        const item  = this.roadCaptainRepo.create({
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
        await this.roadCaptainRepo.softRemove(item);
    }

    // ── In-house Vehicles ─────────────────────────────────────────────────────

    /** Vehicle numbers compare ignoring case, spaces and dashes ("BA 1 KHA 2345" == "ba-1-kha-2345"). */
    private normVehicleNo(v: string) {
        return (v ?? '').toLowerCase().replace(/[\s-]+/g, '');
    }

    /**
     * Attaches the road captain's current name (null if none / since deleted) and the
     * vehicle type's current name. When a vehicle type is set, `vehicleName` is resolved
     * live from it, so renaming a type in Inventory → Vehicle Types is reflected here and
     * in the booking itinerary's vehicle picker. Legacy vehicles keep their stored name.
     */
    private async withCaptainNames(items: InhouseVehicle[]) {
        const captains = await this.roadCaptainRepo.find();
        const names = new Map(captains.map((c) => [c.id, c.name]));
        const types = await this.vehicleTypeRepo.find({ withDeleted: true });
        const typeNames = new Map(types.map((t) => [t.id, t.name]));
        return items.map((v) => {
            const typeName = v.vehicleTypeId ? typeNames.get(v.vehicleTypeId) ?? null : null;
            return {
                ...v,
                vehicleTypeName: typeName,
                vehicleName: typeName ?? v.vehicleName,
                roadCaptainId: v.roadCaptainId && names.has(v.roadCaptainId) ? v.roadCaptainId : null,
                roadCaptainName: v.roadCaptainId ? names.get(v.roadCaptainId) ?? null : null,
            };
        });
    }

    private async assertVehicleTypeExists(vehicleTypeId?: string | null): Promise<VehicleType | null> {
        if (!vehicleTypeId) return null;
        const vt = await this.vehicleTypeRepo.findOne({ where: { id: vehicleTypeId } });
        if (!vt) throw new BadRequestException('Selected vehicle type does not exist');
        return vt;
    }

    private async assertCaptainExists(roadCaptainId?: string | null) {
        if (!roadCaptainId) return;
        const rc = await this.roadCaptainRepo.findOne({ where: { id: roadCaptainId } });
        if (!rc) throw new BadRequestException('Selected road captain does not exist');
    }

    private async assertVehicleNoFree(vehicleNumber: string, exceptId?: string) {
        const key = this.normVehicleNo(vehicleNumber);
        const all = await this.inhouseVehicleRepo.find();
        if (all.some((v) => v.id !== exceptId && this.normVehicleNo(v.vehicleNumber) === key)) {
            throw new ConflictException(`Vehicle number "${vehicleNumber}" already exists`);
        }
    }

    async getInhouseVehicles() {
        const items = await this.inhouseVehicleRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
        return this.withCaptainNames(items);
    }

    /** Document expiry alerts for active in-house vehicles — expired, or expiring within `days` (default 30, max 365). */
    async getInhouseVehicleExpiryAlerts(days?: number) {
        const windowDays = Number.isFinite(days) && (days as number) >= 0 ? Math.min(Math.floor(days as number), 365) : 30;
        const items = await this.inhouseVehicleRepo.find({ where: { isActive: true }, order: { sortOrder: 'ASC', createdAt: 'ASC' } });
        const named = await this.withCaptainNames(items);
        return computeExpiryAlerts(named, windowDays);
    }

    async createInhouseVehicle(dto: CreateInhouseVehicleDto) {
        const vehicleNumber = dto.vehicleNumber.trim();
        if (!vehicleNumber) throw new BadRequestException('Vehicle number is required');
        await this.assertVehicleNoFree(vehicleNumber);
        await this.assertCaptainExists(dto.roadCaptainId);
        const vehicleType = await this.assertVehicleTypeExists(dto.vehicleTypeId);
        const count = await this.inhouseVehicleRepo.count();
        const item = this.inhouseVehicleRepo.create({
            vehicleNumber,
            vehicleTypeId: vehicleType?.id ?? null,
            // The vehicle name now comes from the chosen vehicle type (kept in the same
            // column so the booking itinerary's picker keeps working unchanged).
            vehicleName:   vehicleType ? vehicleType.name : (dto.vehicleName?.trim() || null),
            roadCaptainId: dto.roadCaptainId || null,
            condition:     dto.condition || null,
            blueBookExpiry:    dto.blueBookExpiry || null,
            insuranceExpiry:   dto.insuranceExpiry || null,
            roadTaxExpiry:     dto.roadTaxExpiry || null,
            routePermitExpiry: dto.routePermitExpiry || null,
            pollutionExpiry:   dto.pollutionExpiry || null,
            resourceUrls:  dto.resourceUrls ?? [],
            sortOrder:     count,
        });
        const saved = await this.inhouseVehicleRepo.save(item);
        return (await this.withCaptainNames([saved]))[0];
    }

    async updateInhouseVehicle(id: string, dto: UpdateInhouseVehicleDto) {
        const item = await this.inhouseVehicleRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('In-house vehicle not found');

        if (dto.vehicleNumber !== undefined) {
            const vehicleNumber = dto.vehicleNumber.trim();
            if (!vehicleNumber) throw new BadRequestException('Vehicle number is required');
            await this.assertVehicleNoFree(vehicleNumber, id);
            item.vehicleNumber = vehicleNumber;
        }
        if (dto.vehicleName !== undefined) item.vehicleName = dto.vehicleName?.trim() || null;
        if (dto.vehicleTypeId !== undefined) {
            const vehicleType = await this.assertVehicleTypeExists(dto.vehicleTypeId);
            item.vehicleTypeId = vehicleType?.id ?? null;
            if (vehicleType) item.vehicleName = vehicleType.name;
        }
        if (dto.roadCaptainId !== undefined) {
            await this.assertCaptainExists(dto.roadCaptainId);
            item.roadCaptainId = dto.roadCaptainId || null;
        }
        if (dto.condition !== undefined) item.condition = dto.condition || null;
        if (dto.blueBookExpiry !== undefined)    item.blueBookExpiry    = dto.blueBookExpiry || null;
        if (dto.insuranceExpiry !== undefined)   item.insuranceExpiry   = dto.insuranceExpiry || null;
        if (dto.roadTaxExpiry !== undefined)     item.roadTaxExpiry     = dto.roadTaxExpiry || null;
        if (dto.routePermitExpiry !== undefined) item.routePermitExpiry = dto.routePermitExpiry || null;
        if (dto.pollutionExpiry !== undefined)   item.pollutionExpiry   = dto.pollutionExpiry || null;
        if (dto.resourceUrls !== undefined) item.resourceUrls = dto.resourceUrls;
        if (dto.isActive !== undefined) item.isActive = dto.isActive;
        if (dto.sortOrder !== undefined) item.sortOrder = dto.sortOrder;

        const saved = await this.inhouseVehicleRepo.save(item);
        return (await this.withCaptainNames([saved]))[0];
    }

    async deleteInhouseVehicle(id: string) {
        const item = await this.inhouseVehicleRepo.findOne({ where: { id } });
        if (!item) throw new NotFoundException('In-house vehicle not found');
        await this.inhouseVehicleRepo.softRemove(item);
    }

    // ── Vehicle Consultants ───────────────────────────────────────────────────

    getVehicleConsultants() {
        return this.vehicleConsultantRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createVehicleConsultant(dto: CreatePersonDto) {
        const count = await this.vehicleConsultantRepo.count();
        const item  = this.vehicleConsultantRepo.create({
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
        await this.vehicleConsultantRepo.softRemove(item);
    }

    // ── Agents ────────────────────────────────────────────────────────────────

    async getAgents() {
        const agents = await this.agentRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
        return this.enrichAgentsWithSalesPersons(agents);
    }

    /** Single-agent lookup for the Agent 360 view (Phase 4) — same sales-person enrichment as the list. */
    async getAgent(id: string) {
        const agent = await this.agentRepo.findOne({ where: { id } });
        if (!agent) throw new NotFoundException('Agent not found');
        const [enriched] = await this.enrichAgentsWithSalesPersons([agent]);
        return enriched;
    }

    private async enrichAgentsWithSalesPersons(agents: Agent[]) {
        const allSpIds = new Set<string>();
        for (const a of agents) {
            if (a.salesPersonId) allSpIds.add(a.salesPersonId);
            for (const id of (a.salesPersonIds ?? [])) allSpIds.add(id);
        }

        if (allSpIds.size === 0) {
            return agents.map(a => ({ ...a, salesPerson: null, salesPersons: [] }));
        }

        const sps   = await this.salesPersonRepo.findByIds([...allSpIds]);
        const spMap = new Map(sps.map(s => [s.id, s]));

        return agents.map(a => {
            const ids = (a.salesPersonIds ?? []).length > 0
                ? a.salesPersonIds
                : a.salesPersonId ? [a.salesPersonId] : [];
            return {
                ...a,
                salesPerson:  ids[0] ? (spMap.get(ids[0]) ?? null) : null,
                salesPersons: ids.map(id => spMap.get(id)).filter(Boolean),
            };
        });
    }

    async createAgent(dto: CreateAgentDto) {
        const count          = await this.agentRepo.count();
        const salesPersonIds = dto.salesPersonIds ?? (dto.salesPersonId ? [dto.salesPersonId] : []);
        const salesPersonId  = salesPersonIds[0] ?? dto.salesPersonId ?? null;

        const agent = this.agentRepo.create({
            name:              dto.name,
            agencyAddress:     dto.agencyAddress    ?? null,
            contactPerson:     dto.contactPerson    ?? null,
            contactNumber:     dto.contactNumber    ?? null,
            emailId:           dto.emailId          ?? null,
            invoicingEmailId:  dto.invoicingEmailId ?? null,
            invoicingCurrency: dto.invoicingCurrency ?? dto.currency ?? 'USD',
            currency:          dto.currency          ?? dto.invoicingCurrency ?? 'USD',
            markupPct:         dto.markupPct         ?? 0,
            pricingType:       dto.pricingType       ?? 'default',
            creditFacility:    dto.creditFacility    ?? false,
            creditTerms:       dto.creditTerms       ?? null,
            invoicingTerms:    dto.invoicingTerms    ?? null,
            paymentTerms:      dto.paymentTerms      ?? null,
            invoicingCompany:  dto.invoicingCompany  ?? null,
            salesPersonId,
            salesPersonIds,
            logoUrl:           dto.logoUrl           ?? null,
            sortOrder:         count,
        });
        return this.agentRepo.save(agent);
    }

    async updateAgent(id: string, dto: UpdateAgentDto) {
        const agent = await this.agentRepo.findOne({ where: { id } });
        if (!agent) throw new NotFoundException('Agent not found');

        if (dto.invoicingCurrency && !dto.currency)      dto.currency = dto.invoicingCurrency;
        if (dto.currency && !dto.invoicingCurrency)      dto.invoicingCurrency = dto.currency;
        if (dto.salesPersonIds !== undefined)            dto.salesPersonId = dto.salesPersonIds[0] ?? null;
        else if (dto.salesPersonId !== undefined)        dto.salesPersonIds = dto.salesPersonId ? [dto.salesPersonId] : [];

        Object.assign(agent, dto);
        return this.agentRepo.save(agent);
    }

    async deleteAgent(id: string) {
        const agent = await this.agentRepo.findOne({ where: { id } });
        if (!agent) throw new NotFoundException('Agent not found');
        await this.agentRepo.softRemove(agent);
    }

    // ── Transport Services ────────────────────────────────────────────────────

    getTransportServices() {
        return this.transportServiceRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createTransportService(dto: CreateTransportServiceDto) {
        const count = await this.transportServiceRepo.count();
        const item  = this.transportServiceRepo.create({ ...dto, sortOrder: count });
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
        await this.transportServiceRepo.softRemove(item);
    }

    // ── Guide Staff Members ───────────────────────────────────────────────────

    getGuideStaffMembers() {
        return this.guideStaffRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createGuideStaffMember(dto: CreateGuideStaffMemberDto) {
        const email = dto.email?.trim().toLowerCase();
        if (email) {
            // Soft-deleted members are excluded, so a deleted guide's email can be reused.
            const existing = await this.guideStaffRepo
                .createQueryBuilder('guide')
                .where('LOWER(TRIM(guide.email)) = :email', { email })
                .getOne();
            if (existing) {
                throw new ConflictException(`Email \"${dto.email}\" is already used by \"${existing.guideName}\"`);
            }
        }

        const count = await this.guideStaffRepo.count();
        const item  = this.guideStaffRepo.create({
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
        await this.guideStaffRepo.softRemove(item);
    }

    // ── Activities ────────────────────────────────────────────────────────────

    getActivities() {
        return this.activityRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createActivity(dto: CreateActivityDto) {
        const count = await this.activityRepo.count();
        const item  = this.activityRepo.create({
            productName: dto.productName,
            description: dto.description ?? null,
            sortOrder:   count,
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
        await this.activityRepo.softRemove(item);
    }

    // ── Airport Sectors ───────────────────────────────────────────────────────

    getAirportSectors() {
        return this.airportSectorRepo.find({
            where: { isActive: true },
            order: { sortOrder: 'ASC', sectorName: 'ASC' },
        });
    }

    async createAirportSector(dto: CreateAirportSectorDto): Promise<AirportSector> {
        const existing = await this.airportSectorRepo.findOne({
            where: { sectorName: dto.sectorName },
            withDeleted: true,
        });

        // already exists and active
        if (existing && !existing.deletedAt) {
            throw new ConflictException(
                `Airport sector "${dto.sectorName}" already exists.`,
            );
        }

        // restore soft deleted
        if (existing && existing.deletedAt) {
            await this.airportSectorRepo.restore(existing.id);
            existing.deletedAt = null;
            existing.isActive = true;

            return this.airportSectorRepo.save(existing);
        }

        const count = await this.airportSectorRepo.count();

        const entity = this.airportSectorRepo.create({
            ...dto,
            sortOrder: count,
        });

        return this.airportSectorRepo.save(entity);
    }

    async updateAirportSector(id: string, dto: UpdateAirportSectorDto): Promise<AirportSector> {
        const entity = await this.airportSectorRepo.findOne({ where: { id } });
        if (!entity) throw new NotFoundException(`Airport sector ${id} not found`);
        Object.assign(entity, dto);
        return this.airportSectorRepo.save(entity);
    }

    async deleteAirportSector(id: string): Promise<void> {
        const entity = await this.airportSectorRepo.findOne({ where: { id } });
        if (!entity) throw new NotFoundException(`Airport sector ${id} not found`);
        await this.airportSectorRepo.softRemove(entity);
    }
}