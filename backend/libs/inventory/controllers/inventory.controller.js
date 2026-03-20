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
exports.InventoryController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const inventory_service_1 = require("../services/inventory.service");
const inventory_dto_1 = require("../dto/inventory.dto");
const permissions_decorator_1 = require("../../auth/src/decorators/permissions.decorator");
const BASE = '/inventory';
const UUID = new common_1.ParseUUIDPipe();
let InventoryController = class InventoryController {
    constructor(svc) {
        this.svc = svc;
    }
    getVendorCategories() { return this.svc.vendorCategories.findAll(); }
    createVendorCategory(dto) { return this.svc.vendorCategories.create(dto); }
    updateVendorCategory(id, dto) { return this.svc.vendorCategories.update(id, dto); }
    deleteVendorCategory(id) { return this.svc.vendorCategories.remove(id); }
    getRoomTypes() { return this.svc.roomTypes.findAll(); }
    createRoomType(dto) { return this.svc.roomTypes.create(dto); }
    updateRoomType(id, dto) { return this.svc.roomTypes.update(id, dto); }
    deleteRoomType(id) { return this.svc.roomTypes.remove(id); }
    reorderRoomTypes(dto) { return this.svc.roomTypes.reorder(dto.ids); }
    getVehicleTypes() { return this.svc.vehicleTypes.findAll(); }
    createVehicleType(dto) { return this.svc.vehicleTypes.create(dto); }
    updateVehicleType(id, dto) { return this.svc.vehicleTypes.update(id, dto); }
    deleteVehicleType(id) { return this.svc.vehicleTypes.remove(id); }
    reorderVehicleTypes(dto) { return this.svc.vehicleTypes.reorder(dto.ids); }
    getPermitTypes() { return this.svc.permitTypes.findAll(); }
    createPermitType(dto) { return this.svc.permitTypes.create(dto); }
    updatePermitType(id, dto) { return this.svc.permitTypes.update(id, dto); }
    deletePermitType(id) { return this.svc.permitTypes.remove(id); }
    reorderPermitTypes(dto) { return this.svc.permitTypes.reorder(dto.ids); }
    getProductTypes() { return this.svc.productTypes.findAll(); }
    createProductType(dto) { return this.svc.productTypes.create(dto); }
    updateProductType(id, dto) { return this.svc.productTypes.update(id, dto); }
    deleteProductType(id) { return this.svc.productTypes.remove(id); }
    reorderProductTypes(dto) { return this.svc.productTypes.reorder(dto.ids); }
    getMealPlans() { return this.svc.getMealPlans(); }
    createMealPlan(dto) { return this.svc.createMealPlan(dto); }
    updateMealPlan(id, dto) { return this.svc.updateMealPlan(id, dto); }
    deleteMealPlan(id) { return this.svc.deleteMealPlan(id); }
    getDestinationCodes() { return this.svc.getDestinationCodes(); }
    createDestinationCode(dto) { return this.svc.createDestinationCode(dto); }
    updateDestinationCode(id, dto) { return this.svc.updateDestinationCode(id, dto); }
    deleteDestinationCode(id) { return this.svc.deleteDestinationCode(id); }
    getWorldAreaCodes() { return this.svc.getWorldAreaCodes(); }
    createWorldAreaCode(dto) { return this.svc.createWorldAreaCode(dto); }
    updateWorldAreaCode(id, dto) { return this.svc.updateWorldAreaCode(id, dto); }
    deleteWorldAreaCode(id) { return this.svc.deleteWorldAreaCode(id); }
    reorderWorldAreaCodes(dto) { return this.svc.reorderWorldAreaCodes(dto.ids); }
    getSeasons() { return this.svc.getSeasons(); }
    createSeason(dto) { return this.svc.createSeason(dto); }
    updateSeason(id, dto) { return this.svc.updateSeason(id, dto); }
    deleteSeason(id) { return this.svc.deleteSeason(id); }
    getPassengerThresholds() { return this.svc.getPassengerThresholds(); }
    upsertPassengerThreshold(dto) { return this.svc.upsertPassengerThreshold(dto); }
};
exports.InventoryController = InventoryController;
__decorate([
    (0, common_1.Get)('vendor-categories'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getVendorCategories", null);
__decorate([
    (0, common_1.Post)('vendor-categories'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createVendorCategory", null);
__decorate([
    (0, common_1.Patch)('vendor-categories/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateVendorCategory", null);
__decorate([
    (0, common_1.Delete)('vendor-categories/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteVendorCategory", null);
__decorate([
    (0, common_1.Get)('room-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getRoomTypes", null);
__decorate([
    (0, common_1.Post)('room-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createRoomType", null);
__decorate([
    (0, common_1.Patch)('room-types/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateRoomType", null);
__decorate([
    (0, common_1.Delete)('room-types/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteRoomType", null);
__decorate([
    (0, common_1.Post)('room-types/reorder'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.ReorderItemsDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "reorderRoomTypes", null);
__decorate([
    (0, common_1.Get)('vehicle-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getVehicleTypes", null);
__decorate([
    (0, common_1.Post)('vehicle-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createVehicleType", null);
__decorate([
    (0, common_1.Patch)('vehicle-types/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateVehicleType", null);
__decorate([
    (0, common_1.Delete)('vehicle-types/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteVehicleType", null);
__decorate([
    (0, common_1.Post)('vehicle-types/reorder'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.ReorderItemsDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "reorderVehicleTypes", null);
__decorate([
    (0, common_1.Get)('permit-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getPermitTypes", null);
__decorate([
    (0, common_1.Post)('permit-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createPermitType", null);
__decorate([
    (0, common_1.Patch)('permit-types/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updatePermitType", null);
__decorate([
    (0, common_1.Delete)('permit-types/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deletePermitType", null);
__decorate([
    (0, common_1.Post)('permit-types/reorder'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.ReorderItemsDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "reorderPermitTypes", null);
__decorate([
    (0, common_1.Get)('product-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getProductTypes", null);
__decorate([
    (0, common_1.Post)('product-types'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createProductType", null);
__decorate([
    (0, common_1.Patch)('product-types/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateNamedItemDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateProductType", null);
__decorate([
    (0, common_1.Delete)('product-types/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteProductType", null);
__decorate([
    (0, common_1.Post)('product-types/reorder'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.ReorderItemsDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "reorderProductTypes", null);
__decorate([
    (0, common_1.Get)('meal-plans'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getMealPlans", null);
__decorate([
    (0, common_1.Post)('meal-plans'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateMealPlanDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createMealPlan", null);
__decorate([
    (0, common_1.Patch)('meal-plans/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateMealPlanDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateMealPlan", null);
__decorate([
    (0, common_1.Delete)('meal-plans/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteMealPlan", null);
__decorate([
    (0, common_1.Get)('destination-codes'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getDestinationCodes", null);
__decorate([
    (0, common_1.Post)('destination-codes'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateDestinationCodeDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createDestinationCode", null);
__decorate([
    (0, common_1.Patch)('destination-codes/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateDestinationCodeDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateDestinationCode", null);
__decorate([
    (0, common_1.Delete)('destination-codes/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteDestinationCode", null);
__decorate([
    (0, common_1.Get)('world-area-codes'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getWorldAreaCodes", null);
__decorate([
    (0, common_1.Post)('world-area-codes'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateWorldAreaCodeDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createWorldAreaCode", null);
__decorate([
    (0, common_1.Patch)('world-area-codes/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateWorldAreaCodeDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateWorldAreaCode", null);
__decorate([
    (0, common_1.Delete)('world-area-codes/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteWorldAreaCode", null);
__decorate([
    (0, common_1.Post)('world-area-codes/reorder'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.ReorderItemsDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "reorderWorldAreaCodes", null);
__decorate([
    (0, common_1.Get)('seasons'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getSeasons", null);
__decorate([
    (0, common_1.Post)('seasons'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.CreateSeasonDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "createSeason", null);
__decorate([
    (0, common_1.Patch)('seasons/:id'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_dto_1.UpdateSeasonDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "updateSeason", null);
__decorate([
    (0, common_1.Delete)('seasons/:id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Param)('id', UUID)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "deleteSeason", null);
__decorate([
    (0, common_1.Get)('passenger-thresholds'),
    (0, permissions_decorator_1.RequirePermission)('settings.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "getPassengerThresholds", null);
__decorate([
    (0, common_1.Post)('passenger-thresholds'),
    (0, permissions_decorator_1.RequirePermission)('settings.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_dto_1.UpsertPassengerThresholdDto]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "upsertPassengerThreshold", null);
exports.InventoryController = InventoryController = __decorate([
    (0, swagger_1.ApiTags)('Inventory Setup'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)(BASE),
    __metadata("design:paramtypes", [inventory_service_1.InventoryService])
], InventoryController);
//# sourceMappingURL=inventory.controller.js.map