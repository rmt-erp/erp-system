import { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Repository } from 'typeorm';
import { RolePermission } from '../entities/role-permission.entity';
import { UserRole } from '../entities/user-role.entity';
import { Permission } from '../entities/permission.entity';
export declare class PermissionsGuard implements CanActivate {
    private readonly reflector;
    private readonly userRoleRepository;
    private readonly rolePermissionRepository;
    private readonly permissionRepository;
    constructor(reflector: Reflector, userRoleRepository: Repository<UserRole>, rolePermissionRepository: Repository<RolePermission>, permissionRepository: Repository<Permission>);
    canActivate(context: ExecutionContext): Promise<boolean>;
    private getUserPermissions;
}
//# sourceMappingURL=permissions.guard.d.ts.map