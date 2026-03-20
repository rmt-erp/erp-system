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
exports.VendorPartnerGroup = exports.Vendor = void 0;
const typeorm_1 = require("typeorm");
const inventory_entity_1 = require("../../inventory/entities/inventory.entity");
const financial_policy_entity_1 = require("../../settings/src/financial-policy/entities/financial-policy.entity");
let Vendor = class Vendor {
};
exports.Vendor = Vendor;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)('uuid'),
    __metadata("design:type", String)
], Vendor.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'category_id', type: 'uuid' }),
    __metadata("design:type", String)
], Vendor.prototype, "categoryId", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => inventory_entity_1.VendorCategory, { eager: true }),
    (0, typeorm_1.JoinColumn)({ name: 'category_id' }),
    __metadata("design:type", inventory_entity_1.VendorCategory)
], Vendor.prototype, "category", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'partner_group_id', type: 'varchar', length: 100, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "partnerGroupId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'partner_group_name', type: 'varchar', length: 255, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "partnerGroupName", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 255 }),
    __metadata("design:type", String)
], Vendor.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 20, unique: true }),
    __metadata("design:type", String)
], Vendor.prototype, "code", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'contact_person', type: 'varchar', length: 255, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "contactPerson", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 50, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "position", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 50, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "phone", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 50, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "whatsapp", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 255, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "email", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 100, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "city", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'text', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "address", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'star_rating', type: 'int', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "starRating", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'vat_pan', type: 'varchar', length: 50, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "vatPan", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'tds_applicable', type: 'boolean', default: false }),
    __metadata("design:type", Boolean)
], Vendor.prototype, "tdsApplicable", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'tds_rate_override', type: 'decimal', precision: 5, scale: 2, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "tdsRateOverride", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'financial_policy_id', type: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "financialPolicyId", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => financial_policy_entity_1.FinancialPolicy, { eager: false, nullable: true }),
    (0, typeorm_1.JoinColumn)({ name: 'financial_policy_id' }),
    __metadata("design:type", Object)
], Vendor.prototype, "financialPolicy", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'bank_name', type: 'varchar', length: 255, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "bankName", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'account_number', type: 'varchar', length: 100, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "accountNumber", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'contract_start', type: 'date', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "contractStart", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'contract_end', type: 'date', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "contractEnd", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'payment_terms', type: 'varchar', length: 50, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "paymentTerms", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 10, default: 'NPR' }),
    __metadata("design:type", String)
], Vendor.prototype, "currency", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'internal_rating', type: 'int', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "internalRating", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'room_type_rates', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "roomTypeRates", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'meal_extra_services', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "mealExtraServices", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'child_pricing', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "childPricing", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'market_pricing', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "marketPricing", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'rate_seasons', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "rateSeasons", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'cancellation_policy', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "cancellationPolicy", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'inclusion_tags', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "inclusionTags", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'single_supplement_pct', type: 'decimal', precision: 5, scale: 2, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "singleSupplementPct", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'extra_bed_rate', type: 'decimal', precision: 10, scale: 2, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "extraBedRate", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'foc_every_n_rooms', type: 'int', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "focEveryNRooms", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'additional_products', type: 'jsonb', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "additionalProducts", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'doc_pan_vat', type: 'varchar', length: 500, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "docPanVat", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'doc_company_reg', type: 'varchar', length: 500, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "docCompanyReg", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'doc_tax_clearance', type: 'varchar', length: 500, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "docTaxClearance", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'doc_master_agreement', type: 'varchar', length: 500, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "docMasterAgreement", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'doc_business_license', type: 'varchar', length: 500, nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "docBusinessLicense", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 20, default: 'pending' }),
    __metadata("design:type", String)
], Vendor.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 20, default: 'Primary' }),
    __metadata("design:type", String)
], Vendor.prototype, "tier", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'text', nullable: true }),
    __metadata("design:type", Object)
], Vendor.prototype, "notes", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: 'created_at' }),
    __metadata("design:type", Date)
], Vendor.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: 'updated_at' }),
    __metadata("design:type", Date)
], Vendor.prototype, "updatedAt", void 0);
__decorate([
    (0, typeorm_1.DeleteDateColumn)({ name: 'deleted_at' }),
    __metadata("design:type", Date)
], Vendor.prototype, "deletedAt", void 0);
exports.Vendor = Vendor = __decorate([
    (0, typeorm_1.Entity)({ schema: 'auth_schema', name: 'vendors' })
], Vendor);
let VendorPartnerGroup = class VendorPartnerGroup {
};
exports.VendorPartnerGroup = VendorPartnerGroup;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)('uuid'),
    __metadata("design:type", String)
], VendorPartnerGroup.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'category_id', type: 'uuid' }),
    __metadata("design:type", String)
], VendorPartnerGroup.prototype, "categoryId", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => inventory_entity_1.VendorCategory, { eager: true }),
    (0, typeorm_1.JoinColumn)({ name: 'category_id' }),
    __metadata("design:type", inventory_entity_1.VendorCategory)
], VendorPartnerGroup.prototype, "category", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 255 }),
    __metadata("design:type", String)
], VendorPartnerGroup.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 20, nullable: true }),
    __metadata("design:type", Object)
], VendorPartnerGroup.prototype, "color", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 500, nullable: true }),
    __metadata("design:type", Object)
], VendorPartnerGroup.prototype, "description", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'base_comm_pct', type: 'decimal', precision: 5, scale: 2, default: 0 }),
    __metadata("design:type", Number)
], VendorPartnerGroup.prototype, "baseCommPct", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'pay_terms_days', type: 'int', default: 30 }),
    __metadata("design:type", Number)
], VendorPartnerGroup.prototype, "payTermsDays", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'credit_limit_npr', type: 'decimal', precision: 12, scale: 2, default: 0 }),
    __metadata("design:type", Number)
], VendorPartnerGroup.prototype, "creditLimitNpr", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'varchar', length: 20, nullable: true }),
    __metadata("design:type", Object)
], VendorPartnerGroup.prototype, "code", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'sort_order', type: 'int', default: 0 }),
    __metadata("design:type", Number)
], VendorPartnerGroup.prototype, "sortOrder", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: 'created_at' }),
    __metadata("design:type", Date)
], VendorPartnerGroup.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: 'updated_at' }),
    __metadata("design:type", Date)
], VendorPartnerGroup.prototype, "updatedAt", void 0);
__decorate([
    (0, typeorm_1.DeleteDateColumn)({ name: 'deleted_at' }),
    __metadata("design:type", Date)
], VendorPartnerGroup.prototype, "deletedAt", void 0);
exports.VendorPartnerGroup = VendorPartnerGroup = __decorate([
    (0, typeorm_1.Entity)({ schema: 'auth_schema', name: 'vendor_partner_groups' })
], VendorPartnerGroup);
//# sourceMappingURL=vendor.entity.js.map