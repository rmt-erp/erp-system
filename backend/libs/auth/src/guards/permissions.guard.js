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
exports.PermissionsGuard = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const role_permission_entity_1 = require("../entities/role-permission.entity");
const user_role_entity_1 = require("../entities/user-role.entity");
const permission_entity_1 = require("../entities/permission.entity");
const permissions_decorator_1 = require("../decorators/permissions.decorator");
const public_decorator_1 = require("../decorators/public.decorator");
let PermissionsGuard = class PermissionsGuard {
    constructor(reflector, userRoleRepository, rolePermissionRepository, permissionRepository) {
        this.reflector = reflector;
        this.userRoleRepository = userRoleRepository;
        this.rolePermissionRepository = rolePermissionRepository;
        this.permissionRepository = permissionRepository;
    }
    async canActivate(context) {
        const isPublic = this.reflector.getAllAndOverride(public_decorator_1.IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic)
            return true;
        const requiredPermissions = this.reflector.getAllAndOverride(permissions_decorator_1.PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);
        if (!requiredPermissions || requiredPermissions.length === 0)
            return true;
        const request = context.switchToHttp().getRequest();
        const user = request.user;
        if (!user)
            throw new common_1.ForbiddenException('Not authenticated');
        if (user.roles?.includes('super_admin'))
            return true;
        const userPermissions = await this.getUserPermissions(user.id);
        const hasPermission = requiredPermissions.some((p) => userPermissions.includes(p));
        if (!hasPermission) {
            throw new common_1.ForbiddenException(`Missing required permission: ${requiredPermissions.join(' | ')}`);
        }
        const resolveResourceId = this.reflector.get(permissions_decorator_1.OWNER_CHECK_KEY, context.getHandler());
        if (resolveResourceId) {
            const fullPermission = requiredPermissions[0]?.replace('_own', '');
            if (fullPermission && userPermissions.includes(fullPermission)) {
                return true;
            }
            const resourceOwnerId = resolveResourceId(request);
            if (resourceOwnerId !== user.id) {
                throw new common_1.ForbiddenException('You can only modify your own records');
            }
        }
        return true;
    }
    async getUserPermissions(userId) {
        const userRoles = await this.userRoleRepository.find({
            where: { userId },
            select: ['roleId'],
        });
        if (!userRoles.length)
            return [];
        const roleIds = userRoles.map((ur) => ur.roleId);
        const rolePermissions = await this.rolePermissionRepository.find({
            where: roleIds.map((roleId) => ({ roleId })),
            relations: ['permission'],
        });
        const names = rolePermissions
            .map((rp) => rp.permission?.name)
            .filter(Boolean);
        return [...new Set(names)];
    }
};
exports.PermissionsGuard = PermissionsGuard;
exports.PermissionsGuard = PermissionsGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, typeorm_1.InjectRepository)(user_role_entity_1.UserRole)),
    __param(2, (0, typeorm_1.InjectRepository)(role_permission_entity_1.RolePermission)),
    __param(3, (0, typeorm_1.InjectRepository)(permission_entity_1.Permission)),
    __metadata("design:paramtypes", [core_1.Reflector,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], PermissionsGuard);
//# sourceMappingURL=permissions.guard.js.map