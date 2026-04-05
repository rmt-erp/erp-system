import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VendorCategory } from '../inventory/entities/inventory.entity';
import { FinancialPolicy } from '@app/settings';

// Controllers
import { VendorController } from './controllers/vendors.controller';
import { PartnerGroupController } from './controllers/partner-group.controller';

// Services
import { VendorService } from './services/vendors.service';

// Entities
import { Vendor, VendorPartnerGroup } from './entities/vendor.entity';
import { VendorContractScheduler } from './scheduler/vendor-contract.schedular';
import { NotificationsModule } from '@app/notification';
import { VendorChangeLog } from './entities/vendor-change-log.entity';


@Module({
    imports: [
        TypeOrmModule.forFeature([
            Vendor,
            VendorCategory,
            VendorPartnerGroup,
            VendorChangeLog,
            FinancialPolicy,
        ]),
        NotificationsModule,
    ],
    controllers: [
        VendorController,
        PartnerGroupController,
    ],
    providers: [
        VendorService,
        VendorContractScheduler,
    ],
    exports: [
        VendorService,
        VendorContractScheduler
    ],
})
export class VendorsModule { }
