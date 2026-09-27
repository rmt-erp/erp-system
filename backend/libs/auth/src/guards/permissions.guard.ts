import {
    Injectable,
    CanActivate,
    ExecutionContext,
    ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RolePermission } from '../entities/role-permission.entity';
import { UserRole } from '../entities/user-role.entity';
import { Permission } from '../entities/permission.entity';
import { PERMISSIONS_KEY, OWNER_CHECK_KEY } from '../decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { withImpliedPermissions, hasSuperAdminRole } from '../utils/role-access';

@Injectable()
export class PermissionsGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        @InjectRepository(UserRole)
        private readonly userRoleRepository: Repository<UserRole>,
        @InjectRepository(RolePermission)
        private readonly rolePermissionRepository: Repository<RolePermission>,
        @InjectRepository(Permission)
        private readonly permissionRepository: Repository<Permission>,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        // Skip public routes
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic) return true;

        const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
            PERMISSIONS_KEY,
            [context.getHandler(), context.getClass()],
        );

        // No @RequirePermission decorator → route is accessible to any authenticated user
        if (!requiredPermissions || requiredPermissions.length === 0) return true;

        const request = context.switchToHttp().getRequest();
        const user = request.user;

        if (!user) throw new ForbiddenException('Not authenticated');

        // Super admins bypass all permission checks
        if (hasSuperAdminRole(user.roles)) return true;

        // Resolve all permission names granted to this user: whatever their
        // roles have ticked in the DB, PLUS the permissions that admin-tier
        // roles (admin / administrator / superadmin variants) always hold —
        // currently itinerary.unlock, i.e. Verify & Lock / Unlock. Without
        // the second half, an Admin passed the service-level check but was
        // rejected right here with "Missing required permission:
        // itinerary.unlock" unless someone had ticked that box for them.
        // `user.roles` is the user's CURRENT roles (see JwtStrategy), not the
        // snapshot stored in the token.
        const userPermissions = withImpliedPermissions(
            user.roles,
            await this.getUserPermissions(user.id),
        );

        // ANY match is sufficient
        const hasPermission = requiredPermissions.some((p) =>
            userPermissions.includes(p),
        );

        if (!hasPermission) {
            throw new ForbiddenException(
                `Missing required permission: ${requiredPermissions.join(' | ')}`,
            );
        }

        // Owner-only check (e.g. sales.leads.edit_own)
        const resolveResourceId = this.reflector.get<((req: any) => string) | undefined>(
            OWNER_CHECK_KEY,
            context.getHandler(),
        );

        if (resolveResourceId) {
            // If the user has the full (non-own) permission skip owner check
            const fullPermission = requiredPermissions[0]?.replace('_own', '');
            if (fullPermission && userPermissions.includes(fullPermission)) {
                return true;
            }

            const resourceOwnerId = resolveResourceId(request);
            if (resourceOwnerId !== user.id) {
                throw new ForbiddenException('You can only modify your own records');
            }
        }

        return true;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private async getUserPermissions(userId: string): Promise<string[]> {
        // Get all role IDs for the user
        const userRoles = await this.userRoleRepository.find({
            where: { userId },
            select: ['roleId'],
        });

        if (!userRoles.length) return [];

        const roleIds = userRoles.map((ur) => ur.roleId);

        // Get all permissions for those roles
        const rolePermissions = await this.rolePermissionRepository.find({
            where: roleIds.map((roleId) => ({ roleId })),
            relations: ['permission'],
        });

        const names = rolePermissions
            .map((rp) => rp.permission?.name)
            .filter(Boolean) as string[];

        return [...new Set(names)];
    }
}