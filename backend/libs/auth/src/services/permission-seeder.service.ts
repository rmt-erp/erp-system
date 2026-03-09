import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';

interface PermissionConfig {
    name: string;
    displayName: string;
    module: string;
    action: string;
}

interface RoleConfig {
    name: string;
    displayName: string;
    description: string;
    isSystem: boolean;
    permissions: string[] | '*';
}

interface PermissionsYaml {
    permissions: PermissionConfig[];
    roles: RoleConfig[];
}

@Injectable()
export class PermissionSeederService {
    private readonly logger = new Logger(PermissionSeederService.name);

    constructor(
        @InjectRepository(Role)
        private readonly roleRepository: Repository<Role>,
        @InjectRepository(Permission)
        private readonly permissionRepository: Repository<Permission>,
        @InjectRepository(RolePermission)
        private readonly rolePermissionRepository: Repository<RolePermission>,
    ) { }

    async seedFromYaml(): Promise<void> {
        const configPath = path.join(process.cwd(), 'config', 'permissions.yml');

        if (!fs.existsSync(configPath)) {
            this.logger.error(`Config file not found: ${configPath}`);
            return;
        }

        const fileContent = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(fileContent) as PermissionsYaml;

        // Seed permissions
        this.logger.log('Seeding permissions...');
        await this.seedPermissions(config.permissions);

        // Seed roles
        this.logger.log('Seeding roles...');
        await this.seedRoles(config.roles);

        this.logger.log('Permission seeding completed!');
    }

    private async seedPermissions(permissions: PermissionConfig[]): Promise<void> {
        for (const perm of permissions) {
            const existing = await this.permissionRepository.findOne({
                where: { name: perm.name },
            });

            if (existing) {
                // Update existing
                await this.permissionRepository.update(existing.id, {
                    displayName: perm.displayName,
                    module: perm.module,
                    action: perm.action,
                });
            } else {
                // Create new
                await this.permissionRepository.save({
                    name: perm.name,
                    displayName: perm.displayName,
                    module: perm.module,
                    action: perm.action,
                });
            }
        }
        this.logger.log(`Processed ${permissions.length} permissions`);
    }

    private async seedRoles(roles: RoleConfig[]): Promise<void> {
        const allPermissions = await this.permissionRepository.find();

        for (const roleConfig of roles) {
            let role = await this.roleRepository.findOne({
                where: { name: roleConfig.name },
            });

            if (role) {
                // Update existing role
                await this.roleRepository.update(role.id, {
                    displayName: roleConfig.displayName,
                    description: roleConfig.description,
                    isSystem: roleConfig.isSystem,
                });
            } else {
                // Create new role
                role = await this.roleRepository.save({
                    name: roleConfig.name,
                    displayName: roleConfig.displayName,
                    description: roleConfig.description,
                    isSystem: roleConfig.isSystem,
                });
            }

            // Clear existing role permissions
            await this.rolePermissionRepository.delete({ roleId: role.id });

            // Assign permissions
            const permissionsToAssign = this.resolvePermissions(
                roleConfig.permissions,
                allPermissions,
            );

            for (const perm of permissionsToAssign) {
                await this.rolePermissionRepository.save({
                    roleId: role.id,
                    permissionId: perm.id,
                });
            }

            this.logger.log(
                `Role "${roleConfig.name}" assigned ${permissionsToAssign.length} permissions`,
            );
        }
    }

    private resolvePermissions(
        permissionConfig: string[] | '*',
        allPermissions: Permission[],
    ): Permission[] {
        if (permissionConfig === '*') {
            return allPermissions;
        }

        const resolved: Permission[] = [];

        for (const pattern of permissionConfig) {
            if (pattern.endsWith('.*')) {
                // Wildcard: e.g., "crm.*" matches all crm permissions
                const prefix = pattern.slice(0, -2);
                const matches = allPermissions.filter((p) =>
                    p.name.startsWith(prefix + '.'),
                );
                resolved.push(...matches);
            } else if (pattern.includes('*.')) {
                // Module wildcard with action: e.g., "inventory.*.view"
                const [module, , action] = pattern.split('.');
                const matches = allPermissions.filter(
                    (p) => p.module === module && p.action === action,
                );
                resolved.push(...matches);
            } else {
                // Exact match
                const match = allPermissions.find((p) => p.name === pattern);
                if (match) resolved.push(match);
            }
        }

        // Remove duplicates
        return [...new Map(resolved.map((p) => [p.id, p])).values()];
    }
}
