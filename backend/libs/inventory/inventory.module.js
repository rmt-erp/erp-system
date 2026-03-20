"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const hotels_controller_1 = require("./controllers/hotels.controller");
const vehicles_controller_1 = require("./controllers/vehicles.controller");
const guides_controller_1 = require("./controllers/guides.controller");
const activities_controller_1 = require("./controllers/activities.controller");
const inventory_controller_1 = require("./controllers/inventory.controller");
const hotels_service_1 = require("./services/hotels.service");
const vehicles_service_1 = require("./services/vehicles.service");
const guides_service_1 = require("./services/guides.service");
const activities_service_1 = require("./services/activities.service");
const inventory_service_1 = require("./services/inventory.service");
const hotel_entity_1 = require("./entities/hotel.entity");
const hotel_room_entity_1 = require("./entities/hotel-room.entity");
const hotel_inventory_entity_1 = require("./entities/hotel-inventory.entity");
const hotel_rate_entity_1 = require("./entities/hotel-rate.entity");
const vehicle_entity_1 = require("./entities/vehicle.entity");
const driver_entity_1 = require("./entities/driver.entity");
const guide_entity_1 = require("./entities/guide.entity");
const activity_entity_1 = require("./entities/activity.entity");
const activity_slot_entity_1 = require("./entities/activity-slot.entity");
const equipment_entity_1 = require("./entities/equipment.entity");
const inventory_entity_1 = require("./entities/inventory.entity");
let InventoryModule = class InventoryModule {
};
exports.InventoryModule = InventoryModule;
exports.InventoryModule = InventoryModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                hotel_entity_1.Hotel,
                hotel_room_entity_1.HotelRoom,
                hotel_inventory_entity_1.HotelInventory,
                hotel_rate_entity_1.HotelRate,
                vehicle_entity_1.Vehicle,
                driver_entity_1.Driver,
                guide_entity_1.Guide,
                activity_entity_1.Activity,
                activity_slot_entity_1.ActivitySlot,
                equipment_entity_1.Equipment,
                inventory_entity_1.VendorCategory,
                inventory_entity_1.RoomType,
                inventory_entity_1.VehicleType,
                inventory_entity_1.PermitType,
                inventory_entity_1.ProductType,
                inventory_entity_1.MealPlanCode,
                inventory_entity_1.DestinationCode,
                inventory_entity_1.WorldAreaCode,
                inventory_entity_1.SeasonDefinition,
                inventory_entity_1.PassengerTypeThreshold,
            ]),
        ],
        controllers: [
            hotels_controller_1.HotelsController,
            vehicles_controller_1.VehiclesController,
            guides_controller_1.GuidesController,
            activities_controller_1.ActivitiesController,
            inventory_controller_1.InventoryController,
        ],
        providers: [
            hotels_service_1.HotelsService,
            vehicles_service_1.VehiclesService,
            guides_service_1.GuidesService,
            activities_service_1.ActivitiesService,
            inventory_service_1.InventoryService,
        ],
        exports: [
            typeorm_1.TypeOrmModule,
            hotels_service_1.HotelsService,
            vehicles_service_1.VehiclesService,
            guides_service_1.GuidesService,
            activities_service_1.ActivitiesService,
            inventory_service_1.InventoryService,
        ],
    })
], InventoryModule);
//# sourceMappingURL=inventory.module.js.map