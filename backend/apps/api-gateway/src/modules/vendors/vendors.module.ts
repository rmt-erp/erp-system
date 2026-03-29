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


@Module({
    imports: [
        TypeOrmModule.forFeature([
            Vendor,
            VendorCategory,
            VendorPartnerGroup,
            FinancialPolicy,
        ]),
    ],
    controllers: [
        VendorController,
        PartnerGroupController,
    ],
    providers: [
        VendorService,
    ],
    exports: [
        VendorService,
    ],
})
export class VendorsModule { }
