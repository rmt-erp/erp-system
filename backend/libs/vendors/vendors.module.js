"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VendorsModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const inventory_entity_1 = require("../inventory/entities/inventory.entity");
const financial_policy_entity_1 = require("../settings/src/financial-policy/entities/financial-policy.entity");
const vendors_controller_1 = require("./controllers/vendors.controller");
const contracts_controller_1 = require("./controllers/contracts.controller");
const purchase_orders_controller_1 = require("./controllers/purchase-orders.controller");
const partner_group_controller_1 = require("./controllers/partner-group.controller");
const vendors_service_1 = require("./services/vendors.service");
const contracts_service_1 = require("./services/contracts.service");
const purchase_orders_service_1 = require("./services/purchase-orders.service");
const vendor_entity_1 = require("./entities/vendor.entity");
const vendor_contact_entity_1 = require("./entities/vendor-contact.entity");
const vendor_document_entity_1 = require("./entities/vendor-document.entity");
const vendor_contract_entity_1 = require("./entities/vendor-contract.entity");
const vendor_rate_entity_1 = require("./entities/vendor-rate.entity");
const purchase_order_entity_1 = require("./entities/purchase-order.entity");
const purchase_order_item_entity_1 = require("./entities/purchase-order-item.entity");
const vendor_invoice_entity_1 = require("./entities/vendor-invoice.entity");
const vendor_payment_entity_1 = require("./entities/vendor-payment.entity");
let VendorsModule = class VendorsModule {
};
exports.VendorsModule = VendorsModule;
exports.VendorsModule = VendorsModule = __decorate([
    (0, common_1.Module)({
        imports: [
            typeorm_1.TypeOrmModule.forFeature([
                vendor_entity_1.Vendor,
                inventory_entity_1.VendorCategory,
                vendor_entity_1.VendorPartnerGroup,
                vendor_contact_entity_1.VendorContact,
                vendor_document_entity_1.VendorDocument,
                vendor_contract_entity_1.VendorContract,
                vendor_rate_entity_1.VendorRate,
                purchase_order_entity_1.PurchaseOrder,
                purchase_order_item_entity_1.PurchaseOrderItem,
                vendor_invoice_entity_1.VendorInvoice,
                vendor_payment_entity_1.VendorPayment,
                financial_policy_entity_1.FinancialPolicy,
            ]),
        ],
        controllers: [
            vendors_controller_1.VendorController,
            contracts_controller_1.ContractsController,
            purchase_orders_controller_1.PurchaseOrdersController,
            partner_group_controller_1.PartnerGroupController,
        ],
        providers: [
            vendors_service_1.VendorService,
            contracts_service_1.ContractsService,
            purchase_orders_service_1.PurchaseOrdersService,
        ],
        exports: [
            vendors_service_1.VendorService,
            contracts_service_1.ContractsService,
            purchase_orders_service_1.PurchaseOrdersService,
        ],
    })
], VendorsModule);
//# sourceMappingURL=vendors.module.js.map