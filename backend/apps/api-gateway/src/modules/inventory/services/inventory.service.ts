// services/inventory.service.ts
import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as XLSX from 'xlsx';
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
    AirportTax,
    FuelSurcharge,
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
    CreateAirportTaxDto, UpdateAirportTaxDto,
    CreateFuelSurchargeDto, UpdateFuelSurchargeDto,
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

        async remove(id: string): Promise<void> {
            const item = await repo.findOne({ where: { id } as any });
            if (!item) throw new NotFoundException(`${entityLabel} not found`);
            await repo.softDelete(id);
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
        @InjectRepository(VehicleConsultant)      private vehicleConsultantRepo:   Repository<VehicleConsultant>,
        @InjectRepository(GuideRole)              private guideRoleRepo:           Repository<GuideRole>,
        @InjectRepository(GuideStaffMember)       private guideStaffRepo:          Repository<GuideStaffMember>,
        @InjectRepository(Activity)               private activityRepo:            Repository<Activity>,
        @InjectRepository(AirportTax)             private airportTaxRepo:          Repository<AirportTax>,
        @InjectRepository(FuelSurcharge)          private fuelSurchargeRepo:       Repository<FuelSurcharge>,
    ) {}

    // ── Simple lists ──────────────────────────────────────────────────────────
    readonly vendorCategories = makeSimpleService(this.vendorCatRepo,   'Vendor category');
    readonly roomTypes        = makeSimpleService(this.roomTypeRepo,     'Room type');
    readonly productTypes     = makeSimpleService(this.productTypeRepo,  'Product type');
    readonly units            = makeSimpleService(this.unitRepo,         'Unit');
    readonly packageBases     = makeSimpleService(this.packageBasisRepo, 'Package basis');
    readonly guideRoles       = makeSimpleService(this.guideRoleRepo,    'Guide role');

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
        await this.vehicleTypeRepo.softDelete(id);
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
        await this.salesPersonRepo.softDelete(id);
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
        await this.roadCaptainRepo.softDelete(id);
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
        await this.vehicleConsultantRepo.softDelete(id);
    }

    // ── Agents ────────────────────────────────────────────────────────────────

    async getAgents() {
        const agents = await this.agentRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });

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
        await this.agentRepo.softDelete(id);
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
        await this.transportServiceRepo.softDelete(id);
    }

    // ── Guide Staff Members ───────────────────────────────────────────────────

    getGuideStaffMembers() {
        return this.guideStaffRepo.find({ order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    }

    async createGuideStaffMember(dto: CreateGuideStaffMemberDto) {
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
        await this.guideStaffRepo.softDelete(id);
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
        await this.activityRepo.softDelete(id);
    }

    // ── Airport Taxes ─────────────────────────────────────────────────────────

    getAirportTaxes() {
        return this.airportTaxRepo.find({
            where: { isActive: true },
            order: { sortOrder: 'ASC', airportName: 'ASC' },
        });
    }

    async createAirportTax(dto: CreateAirportTaxDto): Promise<AirportTax> {
        const existing = await this.airportTaxRepo.findOne({
            where: { airportName: dto.airportName },
            withDeleted: true,
        });
        if (existing && !existing.deletedAt) {
            throw new ConflictException(`Airport tax for "${dto.airportName}" already exists.`);
        }
        const count = await this.airportTaxRepo.count();
        const entity = this.airportTaxRepo.create({ ...dto, sortOrder: count });
        return this.airportTaxRepo.save(entity);
    }

    async updateAirportTax(id: string, dto: UpdateAirportTaxDto): Promise<AirportTax> {
        const entity = await this.airportTaxRepo.findOne({ where: { id } });
        if (!entity) throw new NotFoundException(`Airport tax ${id} not found`);
        Object.assign(entity, dto);
        return this.airportTaxRepo.save(entity);
    }

    async deleteAirportTax(id: string): Promise<void> {
        const entity = await this.airportTaxRepo.findOne({ where: { id } });
        if (!entity) throw new NotFoundException(`Airport tax ${id} not found`);
        await this.airportTaxRepo.softDelete(id);
    }

    /**
     * Import airport taxes from an Excel / CSV buffer.
     *
     * Recognised column names (case-insensitive, whitespace-insensitive):
     *   Airport name : "Airport Name", "Airport"
     *   Tax markup   : "Tax", "Airport Tax", "Tax Markup", "Tax %"
     *
     * Rows are upserted by airport name (case-insensitive).
     * Soft-deleted rows with a matching name are restored.
     */
    async importAirportTaxes(buffer: Buffer): Promise<ImportResult> {
        const rows   = parseSpreadsheet(buffer);
        const result: ImportResult = { created: 0, updated: 0, skipped: 0, errors: [] };

        for (let i = 0; i < rows.length; i++) {
            const row    = rows[i];
            const lineNo = i + 2; // 1-indexed + header

            const airportName = findCol(row, ['airport name', 'airport']);
            const taxRaw      = findCol(row, ['tax', 'airport tax', 'tax markup', 'tax %']);

            if (!airportName) {
                result.errors.push(`Row ${lineNo}: "Airport Name" column not found or empty.`);
                result.skipped++;
                continue;
            }

            const taxMarkup = parseFloat(taxRaw ?? '');
            if (isNaN(taxMarkup)) {
                result.errors.push(
                    `Row ${lineNo} (${airportName}): Tax value "${taxRaw}" is not a valid number.`,
                );
                result.skipped++;
                continue;
            }

            const existing = await this.airportTaxRepo
                .createQueryBuilder('at')
                .where('LOWER(at.airport_name) = LOWER(:name)', { name: airportName.trim() })
                .withDeleted()
                .getOne();

            if (existing) {
                existing.taxMarkup = taxMarkup;
                existing.deletedAt = null as any; // restore if soft-deleted
                existing.isActive  = true;
                await this.airportTaxRepo.save(existing);
                result.updated++;
            } else {
                const count  = await this.airportTaxRepo.count();
                const entity = this.airportTaxRepo.create({
                    airportName: airportName.trim(),
                    taxMarkup,
                    sortOrder: count,
                });
                await this.airportTaxRepo.save(entity);
                result.created++;
            }
        }

        return result;
    }

    getFuelSurcharges() {
        return this.fuelSurchargeRepo.find({
            where: { isActive: true },
            order: { sortOrder: 'ASC', sectorName: 'ASC' },
        });
    }

    async createFuelSurcharge(dto: CreateFuelSurchargeDto): Promise<FuelSurcharge> {
        const existing = await this.fuelSurchargeRepo.findOne({
            where: { sectorName: dto.sectorName },
            withDeleted: true,
        });
        if (existing && !existing.deletedAt) {
            throw new ConflictException(`Fuel surcharge for sector "${dto.sectorName}" already exists.`);
        }
        const count  = await this.fuelSurchargeRepo.count();
        const entity = this.fuelSurchargeRepo.create({ ...dto, sortOrder: count });
        return this.fuelSurchargeRepo.save(entity);
    }

    async updateFuelSurcharge(id: string, dto: UpdateFuelSurchargeDto): Promise<FuelSurcharge> {
        const entity = await this.fuelSurchargeRepo.findOne({ where: { id } });
        if (!entity) throw new NotFoundException(`Fuel surcharge ${id} not found`);
        Object.assign(entity, dto);
        return this.fuelSurchargeRepo.save(entity);
    }

    async deleteFuelSurcharge(id: string): Promise<void> {
        const entity = await this.fuelSurchargeRepo.findOne({ where: { id } });
        if (!entity) throw new NotFoundException(`Fuel surcharge ${id} not found`);
        await this.fuelSurchargeRepo.softDelete(id);
    }

    async importFuelSurcharges(buffer: Buffer): Promise<ImportResult> {
        const rows   = parseSpreadsheet(buffer);
        const result: ImportResult = { created: 0, updated: 0, skipped: 0, errors: [] };

        for (let i = 0; i < rows.length; i++) {
            const row    = rows[i];
            const lineNo = i + 2;

            const sectorName   = findCol(row, ['sector name', 'sector']);
            const surchargeRaw = findCol(row, [
                'fuel surcharge',
                'fuel surcharge price',
                'fuel surchage price', // deliberate typo tolerance
                'fuel surchage',
                'surcharge',
                'surcharge markup',
            ]);

            if (!sectorName) {
                result.errors.push(`Row ${lineNo}: "Sector" column not found or empty.`);
                result.skipped++;
                continue;
            }

            const surchargeMarkup = parseFloat(surchargeRaw ?? '');
            if (isNaN(surchargeMarkup)) {
                result.errors.push(
                    `Row ${lineNo} (${sectorName}): Surcharge value "${surchargeRaw}" is not a valid number.`,
                );
                result.skipped++;
                continue;
            }

            const existing = await this.fuelSurchargeRepo
                .createQueryBuilder('fs')
                .where('LOWER(fs.sector_name) = LOWER(:name)', { name: sectorName.trim() })
                .withDeleted()
                .getOne();

            if (existing) {
                existing.surchargeMarkup = surchargeMarkup;
                existing.deletedAt       = null as any;
                existing.isActive        = true;
                await this.fuelSurchargeRepo.save(existing);
                result.updated++;
            } else {
                const count  = await this.fuelSurchargeRepo.count();
                const entity = this.fuelSurchargeRepo.create({
                    sectorName: sectorName.trim(),
                    surchargeMarkup,
                    sortOrder: count,
                });
                await this.fuelSurchargeRepo.save(entity);
                result.created++;
            }
        }

        return result;
    }
}