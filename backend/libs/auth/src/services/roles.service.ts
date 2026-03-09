import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { UserRole } from '../entities/user-role.entity';

export interface CreateRoleDto {
    name: string;
    displayName: string;
    description?: string;
    permissionIds?: string[];
}

export interface UpdateRoleDto {
    displayName?: string;
    description?: string;
    permissionIds?: string[];
}

@Injectable()
export class RolesService {
    constructor(
        @InjectRepository(Role)
        private readonly roleRepository: Repository<Role>,
        @InjectRepository(Permission)
        private readonly permissionRepository: Repository<Permission>,
        @InjectRepository(RolePermission)
        private readonly rolePermissionRepository: Repository<RolePermission>,
        @InjectRepository(UserRole)
        private readonly userRoleRepository: Repository<UserRole>,
    ) { }

    async findAll(): Promise<Role[]> {
        const roles = await this.roleRepository.find({
            order: { isSystem: 'DESC', name: 'ASC' },
        });

        // Load permissions for each role
        for (const role of roles) {
            const rolePermissions = await this.rolePermissionRepository.find({
                where: { roleId: role.id },
                relations: ['permission'],
            });
            (role as any).permissions = rolePermissions.map(rp => rp.permission);
        }

        return roles;
    }

    async findOne(id: string): Promise<Role> {
        const role = await this.roleRepository.findOne({ where: { id } });

        if (!role) {
            throw new NotFoundException('Role not found');
        }

        const rolePermissions = await this.rolePermissionRepository.find({
            where: { roleId: id },
            relations: ['permission'],
        });
        (role as any).permissions = rolePermissions.map(rp => rp.permission);

        return role;
    }

    async create(dto: CreateRoleDto): Promise<Role> {
        const existing = await this.roleRepository.findOne({
            where: { name: dto.name },
        });

        if (existing) {
            throw new ConflictException('Role name already exists');
        }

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

    async update(id: string, dto: UpdateRoleDto): Promise<Role> {
        const role = await this.findOne(id);

        if (role.isSystem) {
            throw new ConflictException('Cannot modify system roles');
        }

        if (dto.displayName) role.displayName = dto.displayName;
        if (dto.description !== undefined) role.description = dto.description;

        await this.roleRepository.save(role);

        if (dto.permissionIds) {
            await this.rolePermissionRepository.delete({ roleId: id });
            await this.assignPermissions(id, dto.permissionIds);
        }

        return this.findOne(id);
    }

    async delete(id: string): Promise<void> {
        const role = await this.findOne(id);

        if (role.isSystem) {
            throw new ConflictException('Cannot delete system roles');
        }

        // Check if role is assigned to users
        const userCount = await this.userRoleRepository.count({ where: { roleId: id } });
        if (userCount > 0) {
            throw new ConflictException(`Role is assigned to ${userCount} users`);
        }

        await this.rolePermissionRepository.delete({ roleId: id });
        await this.roleRepository.delete(id);
    }

    async findAllPermissions(): Promise<Permission[]> {
        return this.permissionRepository.find({
            order: { module: 'ASC', name: 'ASC' },
        });
    }

    async getPermissionsByModule(): Promise<Record<string, Permission[]>> {
        const permissions = await this.findAllPermissions();
        return permissions.reduce((acc, perm) => {
            if (!acc[perm.module]) acc[perm.module] = [];
            acc[perm.module].push(perm);
            return acc;
        }, {} as Record<string, Permission[]>);
    }

    private async assignPermissions(roleId: string, permissionIds: string[]): Promise<void> {
        for (const permissionId of permissionIds) {
            await this.rolePermissionRepository.save({ roleId, permissionId });
        }
    }
}
