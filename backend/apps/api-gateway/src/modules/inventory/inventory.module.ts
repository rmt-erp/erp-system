import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { HotelsController } from './controllers/hotels.controller';
import { VehiclesController } from './controllers/vehicles.controller';
import { GuidesController } from './controllers/guides.controller';
import { ActivitiesController } from './controllers/activities.controller';

// Services
import { HotelsService } from './services/hotels.service';
import { VehiclesService } from './services/vehicles.service';
import { GuidesService } from './services/guides.service';
import { ActivitiesService } from './services/activities.service';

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
        ]),
    ],
    controllers: [
        HotelsController,
        VehiclesController,
        GuidesController,
        ActivitiesController,
    ],
    providers: [
        HotelsService,
        VehiclesService,
        GuidesService,
        ActivitiesService,
    ],
    exports: [
        HotelsService,
        VehiclesService,
        GuidesService,
        ActivitiesService,
    ],
})
export class InventoryModule { }
