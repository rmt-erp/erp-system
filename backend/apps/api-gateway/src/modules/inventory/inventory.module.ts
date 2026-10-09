import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsModule } from '@app/notification';
import { User } from '@app/auth';
import { Department } from '../departments/entities/department.entity';

import { InventoryService } from './services/inventory.service';

import {
    VendorCategory,
    RoomType,
    VehicleType,
    ProductType,
    MealPlanCode,
    DestinationCode,
    WorldAreaCode,
    SeasonDefinition,
    PassengerTypeThreshold,
    Unit,
    PackageBasis,
    Agent,
    SalesPerson,
    TransportService,
    RoadCaptain,
    InhouseVehicle,
    VehicleConsultant,
    GuideRole,
    GuideStaffMember,
    Activity,
    AirportSector,
} from './entities/inventory.entity';
import { InventoryController } from './controllers/inventory.controller';
import { UploadController } from './controllers/upload.controller';
import { InhouseVehicleExpiryScheduler } from './scheduler/inhouse-vehicle-expiry.scheduler';
@Module({
    imports: [
        TypeOrmModule.forFeature([
            VendorCategory,
            RoomType,
            VehicleType,
            ProductType,
            MealPlanCode,
            DestinationCode,
            WorldAreaCode,
            SeasonDefinition,
            PassengerTypeThreshold,
            Unit,
            PackageBasis,
            Agent,
            SalesPerson,
            TransportService,
            RoadCaptain,
            InhouseVehicle,
            VehicleConsultant,
            GuideRole,
            GuideStaffMember,
            Activity,
            AirportSector,
            // Read-only lookups for InhouseVehicleExpiryScheduler (find the Transport
            // department's users) — same cross-module entity registration as CrmModule.
            Department,
            User,
        ]),
        NotificationsModule,
    ],
    controllers: [InventoryController, UploadController],
    providers: [InventoryService, InhouseVehicleExpiryScheduler],
    exports: [InventoryService],
})
export class InventoryModule {}