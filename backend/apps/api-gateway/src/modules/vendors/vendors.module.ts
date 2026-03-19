import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VendorCategory } from '../inventory/entities/inventory.entity';
import { FinancialPolicy } from '../../../../../libs/settings/src/financial-policy/entities/financial-policy.entity';

// Controllers
import { VendorController } from './controllers/vendors.controller';
import { ContractsController } from './controllers/contracts.controller';
import { PurchaseOrdersController } from './controllers/purchase-orders.controller';
import { PartnerGroupController } from './controllers/partner-group.controller';

// Services
import { VendorService } from './services/vendors.service';
import { ContractsService } from './services/contracts.service';
import { PurchaseOrdersService } from './services/purchase-orders.service';

// Entities
import { Vendor, VendorPartnerGroup } from './entities/vendor.entity';
import { VendorContact } from './entities/vendor-contact.entity';
import { VendorDocument } from './entities/vendor-document.entity';
import { VendorContract } from './entities/vendor-contract.entity';
import { VendorRate } from './entities/vendor-rate.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { VendorInvoice } from './entities/vendor-invoice.entity';
import { VendorPayment } from './entities/vendor-payment.entity';


@Module({
    imports: [
        TypeOrmModule.forFeature([
            Vendor,
            VendorCategory,
            VendorPartnerGroup,
            VendorContact,
            VendorDocument,
            VendorContract,
            VendorRate,
            PurchaseOrder,
            PurchaseOrderItem,
            VendorInvoice,
            VendorPayment,
            FinancialPolicy,
        ]),
    ],
    controllers: [
        VendorController,
        ContractsController,
        PurchaseOrdersController,
        PartnerGroupController,
    ],
    providers: [
        VendorService,
        ContractsService,
        PurchaseOrdersService,
    ],
    exports: [
        VendorService,
        ContractsService,
        PurchaseOrdersService,
    ],
})
export class VendorsModule { }
