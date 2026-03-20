import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { HotelsController } from './controllers/hotels.controller';
import { VehiclesController } from './controllers/vehicles.controller';
import { GuidesController } from './controllers/guides.controller';
import { ActivitiesController } from './controllers/activities.controller';
import { InventoryController } from './controllers/inventory.controller';

// Services
import { HotelsService } from './services/hotels.service';
import { VehiclesService } from './services/vehicles.service';
import { GuidesService } from './services/guides.service';
import { ActivitiesService } from './services/activities.service';
import { InventoryService } from './services/inventory.service';

// Entities
import { Hotel } from './entities/hotel.entity';
import { HotelRoom } from './entities/hotel-room.entity';
import { HotelInventory } from './entities/hotel-inventory.entity';
import { HotelRate } from './entities/hotel-rate.entity';
import { Vehicle } from './entities/vehicle.entity';
import { Driver } from './entities/driver.entity';
import { Guide } from './entities/guide.entity';
import { Activity } from './entities/activity.entity';
import { ActivitySlot } from './entities/activity-slot.entity';
import { Equipment } from './entities/equipment.entity';
import {
    VendorCategory,
    RoomType,
    VehicleType,
    PermitType,
    ProductType,
    MealPlanCode,
    DestinationCode,
    WorldAreaCode,
    SeasonDefinition,
    PassengerTypeThreshold,
} from './entities/inventory.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Hotel,
            HotelRoom,
            HotelInventory,
            HotelRate,
            Vehicle,
            Driver,
            Guide,
            Activity,
            ActivitySlot,
            Equipment,
            VendorCategory,
            RoomType,
            VehicleType,
            PermitType,
            ProductType,
            MealPlanCode,
            DestinationCode,
            WorldAreaCode,
            SeasonDefinition,
            PassengerTypeThreshold,
        ]),
    ],
    controllers: [
        HotelsController,
        VehiclesController,
        GuidesController,
        ActivitiesController,
        InventoryController,
    ],
    providers: [
        HotelsService,
        VehiclesService,
        GuidesService,
        ActivitiesService,
        InventoryService,
    ],
    exports: [
        TypeOrmModule,
        HotelsService,
        VehiclesService,
        GuidesService,
        ActivitiesService,
        InventoryService,
    ],
})
export class InventoryModule {}