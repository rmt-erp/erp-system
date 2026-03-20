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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VendorService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const vendor_entity_1 = require("../entities/vendor.entity");
const inventory_entity_1 = require("../../inventory/entities/inventory.entity");
const CATEGORY_PREFIXES = {
    'Hotel / Lodge': 'HTL',
    'Transport': 'TRN',
    'Airline': 'AIR',
    'Guide / Staff': 'GDE',
    'DMC / Receptive': 'DMC',
    'Activity': 'ACT',
    'Miscellaneous': 'MSC',
};
function strippedCategoryName(name) {
    return name.replace(/^\p{Emoji_Presentation}\s*/u, '').trim();
}
function sanitizeJsonbArray(value) {
    if (!value || !Array.isArray(value))
        return value ?? null;
    const result = value
        .map(item => {
        if (item === null || item === undefined)
            return null;
        if (!Array.isArray(item) && typeof item === 'object')
            return item;
        if (Array.isArray(item)) {
            const keys = Object.keys(item);
            if (keys.length === 0)
                return null;
            const obj = {};
            for (const k of keys)
                obj[k] = item[k];
            return obj;
        }
        return null;
    })
        .filter(Boolean);
    return result.length ? result : null;
}
const JSONB_FIELDS = [
    'roomTypeRates',
    'mealExtraServices',
    'childPricing',
    'marketPricing',
    'rateSeasons',
    'cancellationPolicy',
    'inclusionTags',
    'additionalProducts',
];
function sanitizeVendorPayload(dto) {
    const out = { ...dto };
    for (const field of JSONB_FIELDS) {
        if (field in out) {
            out[field] = sanitizeJsonbArray(out[field]);
        }
    }
    return out;
}
function normalizeMealServices(arr) {
    if (!Array.isArray(arr))
        return [];
    return arr.map(s => ({
        name: s.name ?? s.service_name ?? '',
        unit: s.unit ?? '',
        nettRate: s.nettRate ?? s.nett_rate ?? s.nettrate ?? 0,
        fitRate: s.fitRate ?? s.fit_rate ?? s.fitrate ?? 0,
        gitRate: s.gitRate ?? s.git_rate ?? s.gitrate ?? 0,
        mandatory: s.mandatory ?? false,
    }));
}
function normalizeAdditionalProducts(arr) {
    if (!Array.isArray(arr))
        return [];
    return arr.map(p => ({
        name: p.name ?? p.product_name ?? '',
        unit: p.unit ?? '',
        currency: p.currency ?? 'NPR',
        fitRate: p.fitRate ?? p.fit_rate ?? p.fitrate ?? 0,
        gitRate: p.gitRate ?? p.git_rate ?? p.gitrate ?? 0,
    }));
}
function normalizeRoomTypeRates(arr) {
    if (!Array.isArray(arr))
        return [];
    return arr.map(r => ({
        roomTypeName: r.roomTypeName ?? r.room_type_name ?? r.roomtypename ?? '',
        nettPayable: r.nettPayable ?? r.nett_payable ?? r.nettpayable ?? {},
        fit: r.fit ?? {},
        git: r.git ?? {},
    }));
}
function normalizeVendor(vendor) {
    if (vendor.mealExtraServices)
        vendor.mealExtraServices = normalizeMealServices(vendor.mealExtraServices);
    if (vendor.additionalProducts)
        vendor.additionalProducts = normalizeAdditionalProducts(vendor.additionalProducts);
    if (vendor.roomTypeRates)
        vendor.roomTypeRates = normalizeRoomTypeRates(vendor.roomTypeRates);
    return vendor;
}
let VendorService = class VendorService {
    constructor(vendorRepo, categoryRepo) {
        this.vendorRepo = vendorRepo;
        this.categoryRepo = categoryRepo;
    }
    async list(query = {}) {
        const qb = this.vendorRepo
            .createQueryBuilder('v')
            .leftJoinAndSelect('v.category', 'cat')
            .where('v.deleted_at IS NULL')
            .orderBy('v.created_at', 'DESC');
        if (query.categoryId)
            qb.andWhere('v.category_id = :cid', { cid: query.categoryId });
        if (query.status)
            qb.andWhere('v.status = :status', { status: query.status });
        if (query.tier)
            qb.andWhere('v.tier = :tier', { tier: query.tier });
        if (query.search) {
            qb.andWhere('(v.name ILIKE :q OR v.code ILIKE :q OR v.city ILIKE :q)', { q: `%${query.search}%` });
        }
        const vendors = await qb.getMany();
        return vendors.map(normalizeVendor);
    }
    async stats() {
        const rows = await this.vendorRepo
            .createQueryBuilder('v')
            .select('v.category_id', 'categoryId')
            .addSelect('cat.name', 'categoryName')
            .addSelect('COUNT(v.id)', 'count')
            .leftJoin('v.category', 'cat')
            .where('v.deleted_at IS NULL')
            .groupBy('v.category_id')
            .addGroupBy('cat.name')
            .getRawMany();
        return rows.map(r => ({ categoryId: r.categoryId, categoryName: r.categoryName, count: Number(r.count) }));
    }
    async findOne(id) {
        const vendor = await this.vendorRepo.findOne({ where: { id }, relations: ['category'] });
        if (!vendor)
            throw new common_1.NotFoundException('Vendor not found');
        return normalizeVendor(vendor);
    }
    async listHotels() {
        const qb = this.vendorRepo
            .createQueryBuilder('v')
            .leftJoinAndSelect('v.category', 'cat')
            .where('v.deleted_at IS NULL')
            .andWhere('cat.name ILIKE :name', { name: '%Hotel / Lodge%' })
            .andWhere('v.status = :status', { status: 'active' })
            .orderBy('v.name', 'ASC');
        return (await qb.getMany()).map(normalizeVendor);
    }
    async create(dto) {
        const category = await this.categoryRepo.findOne({ where: { id: dto.categoryId } });
        if (!category)
            throw new common_1.NotFoundException('Category not found');
        const clean = sanitizeVendorPayload(dto);
        const code = await this.generateCode(category.name);
        const vendor = this.vendorRepo.create({
            ...clean,
            code,
            status: (clean.status ?? 'pending'),
            tier: (clean.tier ?? 'Primary'),
        });
        return normalizeVendor(await this.vendorRepo.save(vendor));
    }
    async update(id, dto) {
        const vendor = await this.findOne(id);
        const clean = sanitizeVendorPayload(dto);
        Object.assign(vendor, clean);
        return normalizeVendor(await this.vendorRepo.save(vendor));
    }
    async remove(id) {
        await this.findOne(id);
        await this.vendorRepo.softDelete(id);
    }
    async generateCode(categoryName) {
        const stripped = strippedCategoryName(categoryName);
        const prefix = CATEGORY_PREFIXES[stripped] ?? 'MSC';
        const count = await this.vendorRepo
            .createQueryBuilder('v')
            .leftJoin('v.category', 'cat')
            .where('cat.name ILIKE :name', { name: `%${stripped}%` })
            .withDeleted()
            .getCount();
        const seq = String(count + 1).padStart(3, '0');
        const candidate = `${prefix}-${seq}`;
        const exists = await this.vendorRepo.findOne({ where: { code: candidate }, withDeleted: true });
        if (exists)
            return `${prefix}-${String(count + 2).padStart(3, '0')}`;
        return candidate;
    }
};
exports.VendorService = VendorService;
exports.VendorService = VendorService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __param(1, (0, typeorm_1.InjectRepository)(inventory_entity_1.VendorCategory)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository])
], VendorService);
//# sourceMappingURL=vendors.service.js.map