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
exports.RolesService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const role_entity_1 = require("../entities/role.entity");
const permission_entity_1 = require("../entities/permission.entity");
const role_permission_entity_1 = require("../entities/role-permission.entity");
const user_role_entity_1 = require("../entities/user-role.entity");
const role_matrix_dto_1 = require("../dto/role-matrix.dto");
const MODULE_PERMISSION_MAP = {
    M0: ["settings.", "users.", "roles."],
    M1: ["vendors.", "inventory."],
    M2: ["crm.", "packages."],
    M3: ["bookings."],
    M4: ["finance."],
    M5: ["guides.", "operations."],
    M6: ["documents.", "reports."],
};
const LEVEL_PERMISSION_SUFFIXES = {
    M0: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "settings.view",
            "settings.manage",
            "users.view",
            "users.create",
            "users.update",
            "users.delete",
            "roles.view",
            "roles.manage",
            "fiscalYear.view",
            "fiscalYear.manage",
            "currency.view",
            "currency.manage",
            "expenseHeads.view",
            "expenseHeads.manage",
            "brands.view",
            "brands.manage",
            "company.manage",
            "financialPolicy.view",
            "financialPolicy.manage",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: [
            "settings.view",
            "users.view",
            "roles.view",
            "fiscalYear.view",
            "currency.view",
            "expenseHeads.view",
            "brands.view",
            "financialPolicy.view",
        ],
        [role_matrix_dto_1.AccessLevel.OWN]: [],
        [role_matrix_dto_1.AccessLevel.ENTER]: [],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
    M1: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "vendors.view",
            "vendors.create",
            "vendors.update",
            "vendors.delete",
            "inventory.hotels.view",
            "inventory.hotels.manage",
            "inventory.transport.view",
            "inventory.transport.manage",
            "inventory.guides.view",
            "inventory.guides.manage",
            "rateCards.manage",
            "contracts.manage",
            "po.create",
            "po.view",
            "po.approve",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: [
            "vendors.view",
            "inventory.hotels.view",
            "inventory.transport.view",
            "inventory.guides.view",
            "po.view",
        ],
        [role_matrix_dto_1.AccessLevel.OWN]: [
            "vendors.view",
            "vendors.update_own",
            "po.create",
            "po.view",
        ],
        [role_matrix_dto_1.AccessLevel.ENTER]: ["vendors.create"],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
    M2: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "crm.leads.view",
            "crm.leads.create",
            "crm.leads.update",
            "crm.leads.delete",
            "crm.customers.view",
            "crm.customers.manage",
            "crm.quotations.view",
            "crm.quotations.create",
            "crm.quotations.update",
            "crm.quotations.send",
            "packages.view",
            "packages.create",
            "packages.update",
            "packages.delete",
            "seriesTemplates.manage",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: [
            "crm.leads.view",
            "crm.customers.view",
            "crm.quotations.view",
            "packages.view",
        ],
        [role_matrix_dto_1.AccessLevel.OWN]: [
            "crm.leads.view",
            "crm.leads.update_own",
            "crm.quotations.view",
            "crm.quotations.update_own",
            "crm.quotations.send",
        ],
        [role_matrix_dto_1.AccessLevel.ENTER]: ["crm.leads.create", "crm.quotations.create"],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
    M3: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "bookings.view",
            "bookings.create",
            "bookings.update",
            "bookings.cancel",
            "passengers.manage",
            "invoice.generate",
            "invoice.view",
            "payments.collect",
            "payments.view",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: ["bookings.view", "invoice.view", "payments.view"],
        [role_matrix_dto_1.AccessLevel.OWN]: ["bookings.view", "bookings.update_own"],
        [role_matrix_dto_1.AccessLevel.ENTER]: ["bookings.create", "passengers.manage"],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
    M4: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "finance.view",
            "finance.manage",
            "budgets.manage",
            "tds.manage",
            "reconciliation.perform",
            "accounts.receivable",
            "accounts.payable",
            "reports.finance",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: ["finance.view", "reports.finance"],
        [role_matrix_dto_1.AccessLevel.OWN]: [],
        [role_matrix_dto_1.AccessLevel.ENTER]: ["finance.view", "payments.record", "receipts.enter"],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
    M5: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "staff.view",
            "staff.create",
            "staff.update",
            "staff.delete",
            "staff.assign",
            "staff.availability.manage",
            "staff.payments",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: ["staff.view", "staff.availability.view"],
        [role_matrix_dto_1.AccessLevel.OWN]: ["staff.view", "staff.availability.update_own"],
        [role_matrix_dto_1.AccessLevel.ENTER]: ["staff.assign"],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
    M6: {
        [role_matrix_dto_1.AccessLevel.FULL]: [
            "documents.generate",
            "documents.view",
            "reports.view",
            "reports.export",
            "analytics.view",
        ],
        [role_matrix_dto_1.AccessLevel.READ]: ["documents.view", "reports.view"],
        [role_matrix_dto_1.AccessLevel.OWN]: [],
        [role_matrix_dto_1.AccessLevel.ENTER]: ["documents.generate"],
        [role_matrix_dto_1.AccessLevel.NONE]: [],
    },
};
let RolesService = class RolesService {
    constructor(roleRepository, permissionRepository, rolePermissionRepository, userRoleRepository) {
        this.roleRepository = roleRepository;
        this.permissionRepository = permissionRepository;
        this.rolePermissionRepository = rolePermissionRepository;
        this.userRoleRepository = userRoleRepository;
    }
    async findAll() {
        const roles = await this.roleRepository.find({
            order: { isSystem: "DESC", name: "ASC" },
        });
        for (const role of roles) {
            const rolePermissions = await this.rolePermissionRepository.find({
                where: { roleId: role.id },
                relations: ["permission"],
            });
            role.permissions = rolePermissions.map((rp) => rp.permission);
        }
        return roles;
    }
    async findOne(id) {
        const role = await this.roleRepository.findOne({ where: { id } });
        if (!role)
            throw new common_1.NotFoundException("Role not found");
        const rolePermissions = await this.rolePermissionRepository.find({
            where: { roleId: id },
            relations: ["permission"],
        });
        role.permissions = rolePermissions.map((rp) => rp.permission);
        return role;
    }
    async getMatrix() {
        const roles = await this.findAll();
        const modules = Object.keys(MODULE_PERMISSION_MAP);
        const result = roles.map((role) => {
            const permNames = new Set(role.permissions.map((p) => p.name));
            const moduleAccess = {};
            for (const mod of modules) {
                moduleAccess[mod] = this.resolveAccessLevel(mod, permNames);
            }
            return {
                id: role.id,
                name: role.name,
                displayName: role.displayName,
                description: role.description,
                isSystem: role.isSystem,
                modules: moduleAccess,
            };
        });
        return { roles: result, modules };
    }
    async updateRoleFromMatrix(roleId, moduleAccess) {
        const role = await this.roleRepository.findOne({ where: { id: roleId } });
        if (!role)
            throw new common_1.NotFoundException("Role not found");
        const permissionNames = new Set();
        for (const { module, level } of moduleAccess) {
            if (level === role_matrix_dto_1.AccessLevel.NONE)
                continue;
            const moduleLevels = LEVEL_PERMISSION_SUFFIXES[module];
            if (!moduleLevels)
                continue;
            const names = moduleLevels[level];
            if (!names || names.length === 0)
                continue;
            names.forEach((n) => permissionNames.add(n));
        }
        const permissions = permissionNames.size > 0
            ? await this.permissionRepository.find({
                where: { name: (0, typeorm_2.In)([...permissionNames]) },
            })
            : [];
        await this.rolePermissionRepository.delete({ roleId });
        for (const perm of permissions) {
            await this.rolePermissionRepository.save(this.rolePermissionRepository.create({ roleId, permissionId: perm.id }));
        }
        return this.getMatrix();
    }
    async saveBulkMatrix(matrix) {
        for (const [roleId, moduleAccess] of Object.entries(matrix)) {
            await this.updateRoleFromMatrix(roleId, moduleAccess);
        }
        return this.getMatrix();
    }
    async create(dto) {
        const existing = await this.roleRepository.findOne({
            where: { name: dto.name },
        });
        if (existing)
            throw new common_1.ConflictException("Role name already exists");
        const role = await this.roleRepository.save({
            name: dto.name,
            displayName: dto.displayName,
            description: dto.description,
            isSystem: false,
        });
        if (dto.permissionIds?.length) {
            await this.assignPermissions(role.id, dto.permissionIds);
        }
        return this.findOne(role.id);
    }
    async update(id, dto) {
        const role = await this.findOne(id);
        if (role.isSystem)
            throw new common_1.ConflictException("Cannot modify system roles directly — use the matrix endpoint");
        if (dto.displayName)
            role.displayName = dto.displayName;
        if (dto.description !== undefined)
            role.description = dto.description;
        await this.roleRepository.save(role);
        if (dto.permissionIds) {
            await this.rolePermissionRepository.delete({ roleId: id });
            await this.assignPermissions(id, dto.permissionIds);
        }
        return this.findOne(id);
    }
    async delete(id) {
        const role = await this.findOne(id);
        if (role.isSystem)
            throw new common_1.ConflictException("Cannot delete system roles");
        const userCount = await this.userRoleRepository.count({
            where: { roleId: id },
        });
        if (userCount > 0)
            throw new common_1.ConflictException(`Role is assigned to ${userCount} users`);
        await this.rolePermissionRepository.delete({ roleId: id });
        await this.roleRepository.delete(id);
    }
    async findAllPermissions() {
        return this.permissionRepository.find({
            order: { module: "ASC", name: "ASC" },
        });
    }
    async getPermissionsByModule() {
        const permissions = await this.findAllPermissions();
        return permissions.reduce((acc, perm) => {
            if (!acc[perm.module])
                acc[perm.module] = [];
            acc[perm.module].push(perm);
            return acc;
        }, {});
    }
    resolveAccessLevel(module, permNames) {
        const levels = LEVEL_PERMISSION_SUFFIXES[module];
        if (!levels)
            return role_matrix_dto_1.AccessLevel.NONE;
        for (const level of [
            role_matrix_dto_1.AccessLevel.FULL,
            role_matrix_dto_1.AccessLevel.ENTER,
            role_matrix_dto_1.AccessLevel.OWN,
            role_matrix_dto_1.AccessLevel.READ,
        ]) {
            const required = levels[level];
            if (!required || required.length === 0)
                continue;
            if (required.every((p) => permNames.has(p))) {
                return level;
            }
        }
        return role_matrix_dto_1.AccessLevel.NONE;
    }
    async assignPermissions(roleId, permissionIds) {
        for (const permissionId of permissionIds) {
            await this.rolePermissionRepository.save(this.rolePermissionRepository.create({ roleId, permissionId }));
        }
    }
};
exports.RolesService = RolesService;
exports.RolesService = RolesService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(role_entity_1.Role)),
    __param(1, (0, typeorm_1.InjectRepository)(permission_entity_1.Permission)),
    __param(2, (0, typeorm_1.InjectRepository)(role_permission_entity_1.RolePermission)),
    __param(3, (0, typeorm_1.InjectRepository)(user_role_entity_1.UserRole)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], RolesService);
//# sourceMappingURL=roles.service.js.map