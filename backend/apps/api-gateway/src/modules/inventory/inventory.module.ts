import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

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
    VehicleConsultant,
    GuideRole,
    GuideStaffMember,
    Activity,
    AirportTax,
    FuelSurcharge,
} from './entities/inventory.entity';
import { InventoryController } from './controllers/inventory.controller';
import { UploadController } from './controllers/upload.controller';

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
            VehicleConsultant,
            GuideRole,
            GuideStaffMember,
            Activity,
            AirportTax,
            FuelSurcharge,
        ]),
    ],
    controllers: [InventoryController, UploadController],
    providers: [InventoryService],
    exports: [InventoryService],
})
export class InventoryModule {}