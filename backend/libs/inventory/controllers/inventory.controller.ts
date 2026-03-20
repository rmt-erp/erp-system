// controllers/inventory.controller.ts
import {
    Controller, Get, Post, Patch, Delete,
    Body, Param, ParseUUIDPipe, HttpCode, HttpStatus,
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
    ReorderItemsDto,
} from '../dto/inventory.dto';
import { RequirePermission } from '../../auth/src/decorators/permissions.decorator';

const BASE = '/inventory';
const UUID = new ParseUUIDPipe();

@ApiTags('Inventory Setup')
@ApiBearerAuth()
@Controller(BASE)
export class InventoryController {
    constructor(private readonly svc: InventoryService) {}

    // ── Vendor Categories ─────────────────────────────────────────────────────
    @Get('vendor-categories')    @RequirePermission('settings.view')
    getVendorCategories() { return this.svc.vendorCategories.findAll(); }

    @Post('vendor-categories')   @RequirePermission('settings.manage')
    createVendorCategory(@Body() dto: CreateNamedItemDto) { return this.svc.vendorCategories.create(dto); }

    @Patch('vendor-categories/:id') @RequirePermission('settings.manage')
    updateVendorCategory(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.vendorCategories.update(id, dto); }

    @Delete('vendor-categories/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteVendorCategory(@Param('id', UUID) id: string) { return this.svc.vendorCategories.remove(id); }

    // ── Room Types ────────────────────────────────────────────────────────────
    @Get('room-types')    @RequirePermission('settings.view')
    getRoomTypes() { return this.svc.roomTypes.findAll(); }

    @Post('room-types')   @RequirePermission('settings.manage')
    createRoomType(@Body() dto: CreateNamedItemDto) { return this.svc.roomTypes.create(dto); }

    @Patch('room-types/:id') @RequirePermission('settings.manage')
    updateRoomType(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.roomTypes.update(id, dto); }

    @Delete('room-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteRoomType(@Param('id', UUID) id: string) { return this.svc.roomTypes.remove(id); }

    @Post('room-types/reorder') @RequirePermission('settings.manage')
    reorderRoomTypes(@Body() dto: ReorderItemsDto) { return this.svc.roomTypes.reorder(dto.ids); }

    // ── Vehicle Types ─────────────────────────────────────────────────────────
    @Get('vehicle-types')    @RequirePermission('settings.view')
    getVehicleTypes() { return this.svc.vehicleTypes.findAll(); }

    @Post('vehicle-types')   @RequirePermission('settings.manage')
    createVehicleType(@Body() dto: CreateNamedItemDto) { return this.svc.vehicleTypes.create(dto); }

    @Patch('vehicle-types/:id') @RequirePermission('settings.manage')
    updateVehicleType(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.vehicleTypes.update(id, dto); }

    @Delete('vehicle-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteVehicleType(@Param('id', UUID) id: string) { return this.svc.vehicleTypes.remove(id); }

    @Post('vehicle-types/reorder') @RequirePermission('settings.manage')
    reorderVehicleTypes(@Body() dto: ReorderItemsDto) { return this.svc.vehicleTypes.reorder(dto.ids); }

    // ── Permit Types ──────────────────────────────────────────────────────────
    @Get('permit-types')    @RequirePermission('settings.view')
    getPermitTypes() { return this.svc.permitTypes.findAll(); }

    @Post('permit-types')   @RequirePermission('settings.manage')
    createPermitType(@Body() dto: CreateNamedItemDto) { return this.svc.permitTypes.create(dto); }

    @Patch('permit-types/:id') @RequirePermission('settings.manage')
    updatePermitType(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.permitTypes.update(id, dto); }

    @Delete('permit-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deletePermitType(@Param('id', UUID) id: string) { return this.svc.permitTypes.remove(id); }

    @Post('permit-types/reorder') @RequirePermission('settings.manage')
    reorderPermitTypes(@Body() dto: ReorderItemsDto) { return this.svc.permitTypes.reorder(dto.ids); }

    // ── Product Types ─────────────────────────────────────────────────────────
    @Get('product-types')    @RequirePermission('settings.view')
    getProductTypes() { return this.svc.productTypes.findAll(); }

    @Post('product-types')   @RequirePermission('settings.manage')
    createProductType(@Body() dto: CreateNamedItemDto) { return this.svc.productTypes.create(dto); }

    @Patch('product-types/:id') @RequirePermission('settings.manage')
    updateProductType(@Param('id', UUID) id: string, @Body() dto: UpdateNamedItemDto) { return this.svc.productTypes.update(id, dto); }

    @Delete('product-types/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteProductType(@Param('id', UUID) id: string) { return this.svc.productTypes.remove(id); }

    @Post('product-types/reorder') @RequirePermission('settings.manage')
    reorderProductTypes(@Body() dto: ReorderItemsDto) { return this.svc.productTypes.reorder(dto.ids); }

    // ── Meal Plans ────────────────────────────────────────────────────────────
    @Get('meal-plans')    @RequirePermission('settings.view')
    getMealPlans() { return this.svc.getMealPlans(); }

    @Post('meal-plans')   @RequirePermission('settings.manage')
    createMealPlan(@Body() dto: CreateMealPlanDto) { return this.svc.createMealPlan(dto); }

    @Patch('meal-plans/:id') @RequirePermission('settings.manage')
    updateMealPlan(@Param('id', UUID) id: string, @Body() dto: UpdateMealPlanDto) { return this.svc.updateMealPlan(id, dto); }

    @Delete('meal-plans/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteMealPlan(@Param('id', UUID) id: string) { return this.svc.deleteMealPlan(id); }

    // ── Destination Codes ─────────────────────────────────────────────────────
    @Get('destination-codes')    @RequirePermission('settings.view')
    getDestinationCodes() { return this.svc.getDestinationCodes(); }

    @Post('destination-codes')   @RequirePermission('settings.manage')
    createDestinationCode(@Body() dto: CreateDestinationCodeDto) { return this.svc.createDestinationCode(dto); }

    @Patch('destination-codes/:id') @RequirePermission('settings.manage')
    updateDestinationCode(@Param('id', UUID) id: string, @Body() dto: UpdateDestinationCodeDto) { return this.svc.updateDestinationCode(id, dto); }

    @Delete('destination-codes/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteDestinationCode(@Param('id', UUID) id: string) { return this.svc.deleteDestinationCode(id); }

    // ── World Area Codes ──────────────────────────────────────────────────────
    @Get('world-area-codes')    @RequirePermission('settings.view')
    getWorldAreaCodes() { return this.svc.getWorldAreaCodes(); }

    @Post('world-area-codes')   @RequirePermission('settings.manage')
    createWorldAreaCode(@Body() dto: CreateWorldAreaCodeDto) { return this.svc.createWorldAreaCode(dto); }

    @Patch('world-area-codes/:id') @RequirePermission('settings.manage')
    updateWorldAreaCode(@Param('id', UUID) id: string, @Body() dto: UpdateWorldAreaCodeDto) { return this.svc.updateWorldAreaCode(id, dto); }

    @Delete('world-area-codes/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteWorldAreaCode(@Param('id', UUID) id: string) { return this.svc.deleteWorldAreaCode(id); }

    @Post('world-area-codes/reorder') @RequirePermission('settings.manage')
    reorderWorldAreaCodes(@Body() dto: ReorderItemsDto) { return this.svc.reorderWorldAreaCodes(dto.ids); }

    // ── Seasons ───────────────────────────────────────────────────────────────
    @Get('seasons')    @RequirePermission('settings.view')
    getSeasons() { return this.svc.getSeasons(); }

    @Post('seasons')   @RequirePermission('settings.manage')
    createSeason(@Body() dto: CreateSeasonDto) { return this.svc.createSeason(dto); }

    @Patch('seasons/:id') @RequirePermission('settings.manage')
    updateSeason(@Param('id', UUID) id: string, @Body() dto: UpdateSeasonDto) { return this.svc.updateSeason(id, dto); }

    @Delete('seasons/:id') @HttpCode(HttpStatus.NO_CONTENT) @RequirePermission('settings.manage')
    deleteSeason(@Param('id', UUID) id: string) { return this.svc.deleteSeason(id); }

    // ── Passenger Thresholds ──────────────────────────────────────────────────
    @Get('passenger-thresholds')    @RequirePermission('settings.view')
    getPassengerThresholds() { return this.svc.getPassengerThresholds(); }

    @Post('passenger-thresholds')   @RequirePermission('settings.manage')
    upsertPassengerThreshold(@Body() dto: UpsertPassengerThresholdDto) { return this.svc.upsertPassengerThreshold(dto); }
}