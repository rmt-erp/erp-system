// controllers/inventory.controller.ts
import {
    Controller, Get, Post, Patch, Delete,
    Body, Param, ParseUUIDPipe, HttpCode, HttpStatus, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { InventoryService } from '../services/inventory.service';
import {
    CreateNamedItemDto, UpdateNamedItemDto,
    CreateMealPlanDto, UpdateMealPlanDto,
    CreateDestinationCodeDto, UpdateDestinationCodeDto,
    CreateWorldAreaCodeDto, UpdateWorldAreaCodeDto,
    CreateSeasonDto, UpdateSeasonDto,
    UpsertPassengerThresholdDto,
    CreatePackageBasisDto, UpdatePackageBasisDto,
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
    ReorderDto,
} from '../dto/inventory.dto';
import { RequirePermission } from '@app/auth';

const BASE = '/inventory';
const UUID = new ParseUUIDPipe();

@ApiTags('Inventory Setup')
@ApiBearerAuth()
@Controller(BASE)
export class InventoryController {
    constructor(private readonly svc: InventoryService) {}

    // ── Vendor Categories ─────────────────────────────────────────────────────
    @Get('vendor-categories')    @RequirePermission('inventory.lookups.vendorCategories.view', 'settings.view', 'vendors.lookup', 'services.lookup')
    getVendorCategories() { return this.svc.vendorCategories.findAll(); }

    @Post('vendor-categories')   @RequirePermission('inventory.lookups.vendorCategories.manage', 'settings.manage')
    createVendorCategory(@Body() dto: CreateNamedItemDto) { return this.svc.vendorCategories.create(dto); }

    @Patch('vendor-categories/:id') @RequirePermission('inventory.lookups.vendorCategories.manage', 'settings.manage')
    updateVendorCategory(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.vendorCategories.update(id, dto); }

    @Delete('vendor-categories/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.vendorCategories.manage', 'settings.manage')
    deleteVendorCategory(@Param('id', UUID) id: string) { return this.svc.vendorCategories.remove(id); }

    // ── Room Types ────────────────────────────────────────────────────────────
    // @Get('room-types')    @RequirePermission('settings.view')
    // getRoomTypes() { return this.svc.roomTypes.findAll(); }

    // @Post('room-types')   @RequirePermission('settings.manage')
    // createRoomType(@Body() dto: CreateNamedItemDto) { return this.svc.roomTypes.create(dto); }

    // @Patch('room-types/:id') @RequirePermission('settings.manage')
    // updateRoomType(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.roomTypes.update(id, dto); }

    // @Delete('room-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    // deleteRoomType(@Param('id', UUID) id: string) { return this.svc.roomTypes.remove(id); }

    // ── Room Types ────────────────────────────────────────────────────────────────
    @Get('room-types')    @RequirePermission('inventory.lookups.roomTypes.view', 'settings.view', 'vendors.lookup', 'services.lookup')
    getRoomTypes() { return this.svc.getRoomTypes(); }

    @Post('room-types')   @RequirePermission('inventory.lookups.roomTypes.manage', 'settings.manage')
    createRoomType(@Body() dto: CreateRoomTypeDto) { return this.svc.createRoomType(dto); }

    @Patch('room-types/:id') @RequirePermission('inventory.lookups.roomTypes.manage', 'settings.manage')
    updateRoomType(@Param('id', UUID) id: string, @Body() dto: UpdateRoomTypeDto) { return this.svc.updateRoomType(id, dto); }

    @Delete('room-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.roomTypes.manage', 'settings.manage')
    deleteRoomType(@Param('id', UUID) id: string) { return this.svc.deleteRoomType(id); }

    // ── Vehicle Types ─────────────────────────────────────────────────────────
    @Get('vehicle-types')    @RequirePermission('inventory.lookups.vehicleTypes.view', 'settings.view', 'vendors.lookup', 'services.lookup')
    getVehicleTypes() { return this.svc.getVehicleTypes(); }

    @Post('vehicle-types')   @RequirePermission('inventory.lookups.vehicleTypes.manage', 'settings.manage')
    createVehicleType(@Body() dto: CreateVehicleTypeWithMarkupDto) { return this.svc.createVehicleType(dto); }

    @Patch('vehicle-types/reorder') @RequirePermission('inventory.lookups.vehicleTypes.manage', 'settings.manage')
    reorderVehicleTypes(@Body() dto: ReorderDto) { return this.svc.reorderVehicleTypes(dto.items); }

    @Patch('vehicle-types/:id') @RequirePermission('inventory.lookups.vehicleTypes.manage', 'settings.manage')
    updateVehicleType(@Param('id', UUID) id: string, @Body() dto: UpdateVehicleTypeWithMarkupDto) { return this.svc.updateVehicleType(id, dto); }

    @Delete('vehicle-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.vehicleTypes.manage', 'settings.manage')
    deleteVehicleType(@Param('id', UUID) id: string) { return this.svc.deleteVehicleType(id); }

    // ── Transport Services ────────────────────────────────────────────────────
    @Get('transport-services')    @RequirePermission('settings.view')
    getTransportServices() { return this.svc.getTransportServices(); }

    @Post('transport-services')   @RequirePermission('settings.manage')
    createTransportService(@Body() dto: CreateTransportServiceDto) { return this.svc.createTransportService(dto); }

    @Patch('transport-services/:id') @RequirePermission('settings.manage')
    updateTransportService(@Param('id', UUID) id: string, @Body() dto: UpdateTransportServiceDto) { return this.svc.updateTransportService(id, dto); }

    @Delete('transport-services/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteTransportService(@Param('id', UUID) id: string) { return this.svc.deleteTransportService(id); }

    // ── Product Types ─────────────────────────────────────────────────────────
    @Get('product-types')    @RequirePermission('inventory.lookups.productTypes.view', 'settings.view')
    getProductTypes() { return this.svc.productTypes.findAll(); }

    @Post('product-types')   @RequirePermission('inventory.lookups.productTypes.manage', 'settings.manage')
    createProductType(@Body() dto: CreateNamedItemDto) { return this.svc.productTypes.create(dto); }

    @Patch('product-types/:id') @RequirePermission('inventory.lookups.productTypes.manage', 'settings.manage')
    updateProductType(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.productTypes.update(id, dto); }

    @Delete('product-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.productTypes.manage', 'settings.manage')
    deleteProductType(@Param('id', UUID) id: string) { return this.svc.productTypes.remove(id); }

    // ── Meal Plans ────────────────────────────────────────────────────────────
    @Get('meal-plans')    @RequirePermission('inventory.lookups.mealPlans.view', 'settings.view')
    getMealPlans() { return this.svc.getMealPlans(); }

    @Post('meal-plans')   @RequirePermission('inventory.lookups.mealPlans.manage', 'settings.manage')
    createMealPlan(@Body() dto: CreateMealPlanDto) { return this.svc.createMealPlan(dto); }

    @Patch('meal-plans/:id') @RequirePermission('inventory.lookups.mealPlans.manage', 'settings.manage')
    updateMealPlan(@Param('id', UUID) id: string, @Body() dto: UpdateMealPlanDto) { return this.svc.updateMealPlan(id, dto); }

    @Delete('meal-plans/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.mealPlans.manage', 'settings.manage')
    deleteMealPlan(@Param('id', UUID) id: string) { return this.svc.deleteMealPlan(id); }

    // ── Destination Codes ─────────────────────────────────────────────────────
    @Get('destination-codes')    @RequirePermission('destinations.view', 'settings.view')
    getDestinationCodes() { return this.svc.getDestinationCodes(); }

    @Post('destination-codes')   @RequirePermission('destinations.manage', 'settings.manage')
    createDestinationCode(@Body() dto: CreateDestinationCodeDto) { return this.svc.createDestinationCode(dto); }

    @Patch('destination-codes/:id') @RequirePermission('destinations.manage', 'settings.manage')
    updateDestinationCode(@Param('id', UUID) id: string, @Body() dto: UpdateDestinationCodeDto) { return this.svc.updateDestinationCode(id, dto); }

    @Delete('destination-codes/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('destinations.manage', 'settings.manage')
    deleteDestinationCode(@Param('id', UUID) id: string) { return this.svc.deleteDestinationCode(id); }

    // ── World Area Codes ──────────────────────────────────────────────────────
    @Get('world-area-codes')    @RequirePermission('destinations.view', 'settings.view')
    getWorldAreaCodes() { return this.svc.getWorldAreaCodes(); }

    @Post('world-area-codes')   @RequirePermission('destinations.manage', 'settings.manage')
    createWorldAreaCode(@Body() dto: CreateWorldAreaCodeDto) { return this.svc.createWorldAreaCode(dto); }

    @Patch('world-area-codes/:id') @RequirePermission('destinations.manage', 'settings.manage')
    updateWorldAreaCode(@Param('id', UUID) id: string, @Body() dto: UpdateWorldAreaCodeDto) { return this.svc.updateWorldAreaCode(id, dto); }

    @Delete('world-area-codes/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('destinations.manage', 'settings.manage')
    deleteWorldAreaCode(@Param('id', UUID) id: string) { return this.svc.deleteWorldAreaCode(id); }

    // ── Seasons ───────────────────────────────────────────────────────────────
    @Get('seasons')    @RequirePermission('seasons.view', 'settings.view')
    getSeasons() { return this.svc.getSeasons(); }

    @Post('seasons')   @RequirePermission('seasons.manage', 'settings.manage')
    createSeason(@Body() dto: CreateSeasonDto) { return this.svc.createSeason(dto); }

    @Patch('seasons/:id') @RequirePermission('seasons.manage', 'settings.manage')
    updateSeason(@Param('id', UUID) id: string, @Body() dto: UpdateSeasonDto) { return this.svc.updateSeason(id, dto); }

    @Delete('seasons/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('seasons.manage', 'settings.manage')
    deleteSeason(@Param('id', UUID) id: string) { return this.svc.deleteSeason(id); }

    // ── Passenger Thresholds ──────────────────────────────────────────────────
    @Get('passenger-thresholds')    @RequirePermission('inventory.lookups.passengerTypes.view', 'settings.view')
    getPassengerThresholds() { return this.svc.getPassengerThresholds(); }

    @Post('passenger-thresholds')   @RequirePermission('inventory.lookups.passengerTypes.manage', 'settings.manage')
    upsertPassengerThreshold(@Body() dto: UpsertPassengerThresholdDto) { return this.svc.upsertPassengerThreshold(dto); }

    // ── Units ─────────────────────────────────────────────────────────────────
    @Get('units')    @RequirePermission('inventory.lookups.units.view', 'settings.view')
    getUnits() { return this.svc.units.findAll(); }

    @Post('units')   @RequirePermission('inventory.lookups.units.manage', 'settings.manage')
    createUnit(@Body() dto: CreateNamedItemDto) { return this.svc.units.create(dto); }

    @Patch('units/:id') @RequirePermission('inventory.lookups.units.manage', 'settings.manage')
    updateUnit(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.units.update(id, dto); }

    @Delete('units/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.units.manage', 'settings.manage')
    deleteUnit(@Param('id', UUID) id: string) { return this.svc.units.remove(id); }

    // ── Package Bases ─────────────────────────────────────────────────────────
    @Get('package-bases')    @RequirePermission('inventory.lookups.packageBases.view', 'settings.view')
    getPackageBases() { return this.svc.packageBases.findAll(); }

    @Post('package-bases')   @RequirePermission('inventory.lookups.packageBases.manage', 'settings.manage')
    createPackageBasis(@Body() dto: CreatePackageBasisDto) { return this.svc.packageBases.create(dto); }

    @Patch('package-bases/:id') @RequirePermission('inventory.lookups.packageBases.manage', 'settings.manage')
    updatePackageBasis(@Param('id', UUID) id: string, @Body() dto: UpdatePackageBasisDto) { return this.svc.packageBases.update(id, dto); }

    @Delete('package-bases/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.packageBases.manage', 'settings.manage')
    deletePackageBasis(@Param('id', UUID) id: string) { return this.svc.packageBases.remove(id); }

    // ── Sales Persons ─────────────────────────────────────────────────────────
    @Get('sales-persons')    @RequirePermission('settings.view')
    @ApiOperation({ summary: 'List all sales persons' })
    getSalesPersons() { return this.svc.getSalesPersons(); }

    @Post('sales-persons')   @RequirePermission('settings.manage')
    createSalesPerson(@Body() dto: CreateSalesPersonDto) { return this.svc.createSalesPerson(dto); }

    @Patch('sales-persons/:id') @RequirePermission('settings.manage')
    updateSalesPerson(@Param('id', UUID) id: string, @Body() dto: UpdateSalesPersonDto) { return this.svc.updateSalesPerson(id, dto); }

    @Delete('sales-persons/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteSalesPerson(@Param('id', UUID) id: string) { return this.svc.deleteSalesPerson(id); }

    // ── Agents ────────────────────────────────────────────────────────────────
    @Get('agents')    @RequirePermission('inventory.lookups.agents.view', 'settings.view')
    getAgents() { return this.svc.getAgents(); }

    // Agent 360 view (Phase 4) — gated on vendors.view too since that's
    // where the detail page lives, alongside the existing lookup permission.
    @Get('agents/:id') @RequirePermission('inventory.lookups.agents.view', 'settings.view', 'vendors.view')
    getAgent(@Param('id', UUID) id: string) { return this.svc.getAgent(id); }

    @Post('agents')   @RequirePermission('inventory.lookups.agents.manage', 'settings.manage')
    createAgent(@Body() dto: CreateAgentDto) { return this.svc.createAgent(dto); }

    @Patch('agents/:id') @RequirePermission('inventory.lookups.agents.manage', 'settings.manage')
    updateAgent(@Param('id', UUID) id: string, @Body() dto: UpdateAgentDto) { return this.svc.updateAgent(id, dto); }

    @Delete('agents/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.agents.manage', 'settings.manage')
    deleteAgent(@Param('id', UUID) id: string) { return this.svc.deleteAgent(id); }

    // ── Road Captains ─────────────────────────────────────────────────────────────
    @Get('road-captains')    @RequirePermission('inventory.lookups.roadCaptains.view', 'settings.view')
    getRoadCaptains() { return this.svc.getRoadCaptains(); }

    @Post('road-captains')   @RequirePermission('inventory.lookups.roadCaptains.manage', 'settings.manage')
    createRoadCaptain(@Body() dto: CreatePersonDto) { return this.svc.createRoadCaptain(dto); }

    @Patch('road-captains/:id') @RequirePermission('inventory.lookups.roadCaptains.manage', 'settings.manage')
    updateRoadCaptain(@Param('id', UUID) id: string, @Body() dto: UpdatePersonDto) { return this.svc.updateRoadCaptain(id, dto); }

    @Delete('road-captains/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.roadCaptains.manage', 'settings.manage')
    deleteRoadCaptain(@Param('id', UUID) id: string) { return this.svc.deleteRoadCaptain(id); }

    // ── In-house Vehicles ─────────────────────────────────────────────────────────
    // GET is also open to anyone who can view bookings: the booking itinerary's
    // Vehicle Number dropdown reads this list.
    @Get('inhouse-vehicles')    @RequirePermission('inventory.lookups.inhouseVehicles.view', 'settings.view', 'bookings.view')
    getInhouseVehicles() { return this.svc.getInhouseVehicles(); }

    /** Blue Book / Insurance / … documents that are expired or expire within `days` (default 30), most urgent first. */
    @Get('inhouse-vehicles/expiry-alerts') @RequirePermission('inventory.lookups.inhouseVehicles.view', 'settings.view', 'bookings.view')
    getInhouseVehicleExpiryAlerts(@Query('days') days?: string) { return this.svc.getInhouseVehicleExpiryAlerts(days ? Number(days) : undefined); }

    @Post('inhouse-vehicles')   @RequirePermission('inventory.lookups.inhouseVehicles.manage', 'settings.manage')
    createInhouseVehicle(@Body() dto: CreateInhouseVehicleDto) { return this.svc.createInhouseVehicle(dto); }

    @Patch('inhouse-vehicles/:id') @RequirePermission('inventory.lookups.inhouseVehicles.manage', 'settings.manage')
    updateInhouseVehicle(@Param('id', UUID) id: string, @Body() dto: UpdateInhouseVehicleDto) { return this.svc.updateInhouseVehicle(id, dto); }

    @Delete('inhouse-vehicles/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.inhouseVehicles.manage', 'settings.manage')
    deleteInhouseVehicle(@Param('id', UUID) id: string) { return this.svc.deleteInhouseVehicle(id); }

    // ── Vehicle Consultants ───────────────────────────────────────────────────────
    @Get('vehicle-consultants')    @RequirePermission('inventory.lookups.vehicleConsultants.view', 'settings.view')
    getVehicleConsultants() { return this.svc.getVehicleConsultants(); }

    @Post('vehicle-consultants')   @RequirePermission('inventory.lookups.vehicleConsultants.manage', 'settings.manage')
    createVehicleConsultant(@Body() dto: CreatePersonDto) { return this.svc.createVehicleConsultant(dto); }

    @Patch('vehicle-consultants/:id') @RequirePermission('inventory.lookups.vehicleConsultants.manage', 'settings.manage')
    updateVehicleConsultant(@Param('id', UUID) id: string, @Body() dto: UpdatePersonDto) { return this.svc.updateVehicleConsultant(id, dto); }

    @Delete('vehicle-consultants/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.vehicleConsultants.manage', 'settings.manage')
    deleteVehicleConsultant(@Param('id', UUID) id: string) { return this.svc.deleteVehicleConsultant(id); }

    // ── Guide Roles ───────────────────────────────────────────────────────────────
    @Get('guide-roles')    @RequirePermission('inventory.lookups.guideRoles.view', 'settings.view', 'vendors.lookup', 'services.lookup')
    getGuideRoles() { return this.svc.getGuideRoles(); }

    @Post('guide-roles')   @RequirePermission('inventory.lookups.guideRoles.manage', 'settings.manage')
    createGuideRole(@Body() dto: CreateGuideRoleDto) { return this.svc.createGuideRole(dto); }

    @Patch('guide-roles/:id') @RequirePermission('inventory.lookups.guideRoles.manage', 'settings.manage')
    updateGuideRole(@Param('id', UUID) id: string, @Body() dto: UpdateGuideRoleDto) { return this.svc.updateGuideRole(id, dto); }

    @Delete('guide-roles/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.guideRoles.manage', 'settings.manage')
    deleteGuideRole(@Param('id', UUID) id: string) { return this.svc.deleteGuideRole(id); }

    // ── Guide Staff Members ───────────────────────────────────────────────────────
    @Get('guide-staff')    @RequirePermission('inventory.lookups.guideStaff.view', 'settings.view')
    getGuideStaffMembers() { return this.svc.getGuideStaffMembers(); }

    @Post('guide-staff')   @RequirePermission('inventory.lookups.guideStaff.manage', 'settings.manage')
    createGuideStaffMember(@Body() dto: CreateGuideStaffMemberDto) { return this.svc.createGuideStaffMember(dto); }

    @Patch('guide-staff/:id') @RequirePermission('inventory.lookups.guideStaff.manage', 'settings.manage')
    updateGuideStaffMember(@Param('id', UUID) id: string, @Body() dto: UpdateGuideStaffMemberDto) { return this.svc.updateGuideStaffMember(id, dto); }

    @Delete('guide-staff/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.lookups.guideStaff.manage', 'settings.manage')
    deleteGuideStaffMember(@Param('id', UUID) id: string) { return this.svc.deleteGuideStaffMember(id); }

    // ── Activities ────────────────────────────────────────────────────────────────
    @Get('activities')    @RequirePermission('inventory.activities.view', 'settings.view', 'vendors.lookup', 'services.lookup')
    getActivities() { return this.svc.getActivities(); }

    @Post('activities')   @RequirePermission('inventory.activities.manage', 'settings.manage')
    createActivity(@Body() dto: CreateActivityDto) { return this.svc.createActivity(dto); }

    @Patch('activities/:id') @RequirePermission('inventory.activities.manage', 'settings.manage')
    updateActivity(@Param('id', UUID) id: string, @Body() dto: UpdateActivityDto) { return this.svc.updateActivity(id, dto); }

    @Delete('activities/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('inventory.activities.manage', 'settings.manage')
    deleteActivity(@Param('id', UUID) id: string) { return this.svc.deleteActivity(id); }

    @Get('airport-sectors')
    @RequirePermission('inventory.lookups.airportSectors.view', 'settings.view')
    getAirportSectors() { return this.svc.getAirportSectors(); }
    
    @Post('airport-sectors')
    @RequirePermission('inventory.lookups.airportSectors.manage', 'settings.manage')
    createAirportSector(@Body() dto: CreateAirportSectorDto) {
        return this.svc.createAirportSector(dto);
    }
    
    @Patch('airport-sectors/:id')
    @RequirePermission('inventory.lookups.airportSectors.manage', 'settings.manage')
    updateAirportSector(@Param('id', UUID) id: string, @Body() dto: UpdateAirportSectorDto) {
        return this.svc.updateAirportSector(id, dto);
    }
    
    @Delete('airport-sectors/:id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @RequirePermission('inventory.lookups.airportSectors.manage', 'settings.manage')
    deleteAirportSector(@Param('id', UUID) id: string) {
        return this.svc.deleteAirportSector(id);
    }
    
}