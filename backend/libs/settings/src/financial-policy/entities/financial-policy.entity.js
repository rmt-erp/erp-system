"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FinancialPolicy = void 0;
const typeorm_1 = require("typeorm");
let FinancialPolicy = class FinancialPolicy {
};
exports.FinancialPolicy = FinancialPolicy;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)('uuid'),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'tds_rate', type: 'decimal', precision: 5, scale: 2, default: 15 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "tdsRate", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'vat_rate', type: 'decimal', precision: 5, scale: 2, default: 13 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "vatRate", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'tds_auto_calculate', type: 'boolean', default: true }),
    __metadata("design:type", Boolean)
], FinancialPolicy.prototype, "tdsAutoCalculate", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'vat_auto_apply', type: 'boolean', default: true }),
    __metadata("design:type", Boolean)
], FinancialPolicy.prototype, "vatAutoApply", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'payment_terms_days', type: 'int', default: 30 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "paymentTermsDays", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'overdue_alert_days', type: 'int', default: 7 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "overdueAlertDays", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'default_commission_pct', type: 'decimal', precision: 5, scale: 2, default: 10 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "defaultCommissionPct", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'show_commission_on_invoice', type: 'boolean', default: true }),
    __metadata("design:type", Boolean)
], FinancialPolicy.prototype, "showCommissionOnInvoice", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'commission_type', type: 'varchar', length: 20, default: 'percentage' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "commissionType", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'commission_flat_fee', type: 'decimal', precision: 10, scale: 2, default: 0 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "commissionFlatFee", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'commission_applies_to_vendor', type: 'boolean', default: true }),
    __metadata("design:type", Boolean)
], FinancialPolicy.prototype, "commissionAppliesToVendor", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'commission_applies_to_agent', type: 'boolean', default: true }),
    __metadata("design:type", Boolean)
], FinancialPolicy.prototype, "commissionAppliesToAgent", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'commission_tiers', type: 'jsonb', nullable: true, default: null }),
    __metadata("design:type", Object)
], FinancialPolicy.prototype, "commissionTiers", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'receipt_prefix', type: 'varchar', default: 'REC' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "receiptPrefix", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'receipt_fy_code', type: 'varchar', default: '2081' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "receiptFyCode", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'receipt_digits', type: 'int', default: 5 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "receiptDigits", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'invoice_prefix', type: 'varchar', default: 'INV' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "invoicePrefix", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'invoice_fy_code', type: 'varchar', default: '2081' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "invoiceFyCode", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'invoice_digits', type: 'int', default: 5 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "invoiceDigits", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'budget_prefix', type: 'varchar', default: 'BUD' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "budgetPrefix", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'budget_fy_code', type: 'varchar', default: '2081' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "budgetFyCode", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'budget_digits', type: 'int', default: 5 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "budgetDigits", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'extra_sales_prefix', type: 'varchar', default: 'EX' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "extraSalesPrefix", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'extra_sales_fy_code', type: 'varchar', default: '2081' }),
    __metadata("design:type", String)
], FinancialPolicy.prototype, "extraSalesFyCode", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'extra_sales_digits', type: 'int', default: 5 }),
    __metadata("design:type", Number)
], FinancialPolicy.prototype, "extraSalesDigits", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: 'created_at' }),
    __metadata("design:type", Date)
], FinancialPolicy.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: 'updated_at' }),
    __metadata("design:type", Date)
], FinancialPolicy.prototype, "updatedAt", void 0);
exports.FinancialPolicy = FinancialPolicy = __decorate([
    (0, typeorm_1.Entity)({ schema: 'auth_schema', name: 'financial_policy' })
], FinancialPolicy);
//# sourceMappingURL=financial-policy.entity.js.map