import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { InventoryService } from './services/inventory.service';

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
    Unit,
    PackageBasis,
    Agent,
} from './entities/inventory.entity';
import { InventoryController } from './controllers/inventory.controller';

@Module({
    imports: [
        TypeOrmModule.forFeature([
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
            Unit,
            PackageBasis,
            Agent
        ]),
    ],
    controllers: [InventoryController],
    providers: [
        InventoryService,
    ],
    exports: [
        InventoryService,
    ],
})
export class InventoryModule {}