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
exports.PartnerGroupController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const vendor_entity_1 = require("../entities/vendor.entity");
const partner_group_dto_1 = require("../dto/partner-group.dto");
const common_2 = require("@nestjs/common");
const permissions_decorator_1 = require("../../auth/src/decorators/permissions.decorator");
let PartnerGroupController = class PartnerGroupController {
    constructor(repo) {
        this.repo = repo;
    }
    findAll(categoryId) {
        if (categoryId) {
            return this.repo.find({ where: { categoryId }, order: { sortOrder: 'ASC' } });
        }
        return this.repo.find({ order: { sortOrder: 'ASC' } });
    }
    async create(dto) {
        const count = await this.repo.count({ where: { categoryId: dto.categoryId } });
        const entity = this.repo.create({ ...dto, sortOrder: count });
        return this.repo.save(entity);
    }
    async update(id, dto) {
        const item = await this.repo.findOne({ where: { id } });
        if (!item)
            throw new common_2.NotFoundException('Partner group not found');
        Object.assign(item, dto);
        return this.repo.save(item);
    }
    async remove(id) {
        await this.repo.softDelete(id);
    }
};
exports.PartnerGroupController = PartnerGroupController;
__decorate([
    (0, common_1.Get)(),
    (0, permissions_decorator_1.RequirePermission)('vendors.view'),
    __param(0, (0, common_1.Query)('categoryId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], PartnerGroupController.prototype, "findAll", null);
__decorate([
    (0, common_1.Post)(),
    (0, permissions_decorator_1.RequirePermission)('vendors.manage'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [partner_group_dto_1.CreatePartnerGroupDto]),
    __metadata("design:returntype", Promise)
], PartnerGroupController.prototype, "create", null);
__decorate([
    (0, common_1.Patch)(':id'),
    (0, permissions_decorator_1.RequirePermission)('vendors.manage'),
    __param(0, (0, common_1.Param)('id', new common_1.ParseUUIDPipe())),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, partner_group_dto_1.UpdatePartnerGroupDto]),
    __metadata("design:returntype", Promise)
], PartnerGroupController.prototype, "update", null);
__decorate([
    (0, common_1.Delete)(':id'),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    (0, permissions_decorator_1.RequirePermission)('vendors.manage'),
    __param(0, (0, common_1.Param)('id', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PartnerGroupController.prototype, "remove", null);
exports.PartnerGroupController = PartnerGroupController = __decorate([
    (0, swagger_1.ApiTags)('Vendor Partner Groups'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('/vendor-partner-groups'),
    __param(0, (0, typeorm_1.InjectRepository)(vendor_entity_1.VendorPartnerGroup)),
    __metadata("design:paramtypes", [typeorm_2.Repository])
], PartnerGroupController);
//# sourceMappingURL=partner-group.controller.js.map