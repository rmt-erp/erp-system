import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { VendorsController } from './controllers/vendors.controller';
import { ContractsController } from './controllers/contracts.controller';
import { PurchaseOrdersController } from './controllers/purchase-orders.controller';

// Services
import { VendorsService } from './services/vendors.service';
import { ContractsService } from './services/contracts.service';
import { PurchaseOrdersService } from './services/purchase-orders.service';

// Entities
import { Vendor } from './entities/vendor.entity';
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
            VendorContact,
            VendorDocument,
            VendorContract,
            VendorRate,
            PurchaseOrder,
            PurchaseOrderItem,
            VendorInvoice,
            VendorPayment,
        ]),
    ],
    controllers: [
        VendorsController,
        ContractsController,
        PurchaseOrdersController,
    ],
    providers: [
        VendorsService,
        ContractsService,
        PurchaseOrdersService,
    ],
    exports: [
        VendorsService,
        ContractsService,
        PurchaseOrdersService,
    ],
})
export class VendorsModule { }
