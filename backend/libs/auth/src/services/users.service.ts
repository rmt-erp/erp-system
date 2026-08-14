import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import { Role } from '../entities/role.entity';
import { Department } from '../../../../apps/api-gateway/src/modules/departments/entities/department.entity';

export interface CreateUserDto {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    departmentId?: string | null;
    roleIds?: string[];
}

export interface UpdateUserDto {
    firstName?: string;
    lastName?: string;
    phone?: string;
    isActive?: boolean;
    departmentId?: string | null;
    roleIds?: string[];
}

@Injectable()
export class UsersService {
    constructor(
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(UserRole)
        private readonly userRoleRepository: Repository<UserRole>,
        @InjectRepository(Role)
        private readonly roleRepository: Repository<Role>,
        @InjectRepository(Department)
        private readonly departmentRepository: Repository<Department>,
    ) { }

    async findAll(): Promise<User[]> {
        return this.userRepository.find({
            relations: ['userRoles', 'userRoles.role', 'department'],
            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: string): Promise<User> {
        const user = await this.userRepository.findOne({
            where: { id },
            relations: ['userRoles', 'userRoles.role', 'department'],
        });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        return user;
    }

    async create(dto: CreateUserDto): Promise<User> {
        const existing = await this.userRepository.findOne({
            where: { email: dto.email },
        });

        if (existing) {
            throw new ConflictException('Email already registered');
        }

        if (dto.departmentId) {
            await this.assertDepartmentExists(dto.departmentId);
        }

        const passwordHash = await bcrypt.hash(dto.password, 10);

        const user = await this.userRepository.save({
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone,
            departmentId: dto.departmentId ?? null,
        });

        // Assign roles
        if (dto.roleIds?.length) {
            await this.assignRoles(user.id, dto.roleIds);
        }

        return this.findOne(user.id);
    }

    async update(id: string, dto: UpdateUserDto): Promise<User> {
        const user = await this.findOne(id);

        if (dto.firstName) user.firstName = dto.firstName;
        if (dto.lastName) user.lastName = dto.lastName;
        if (dto.phone !== undefined) user.phone = dto.phone;
        if (dto.isActive !== undefined) user.isActive = dto.isActive;

        if (dto.departmentId !== undefined) {
            if (dto.departmentId) {
                await this.assertDepartmentExists(dto.departmentId);
            }
            user.departmentId = dto.departmentId; // null clears the assignment
        }

        await this.userRepository.save(user);

        // Update roles if provided
        if (dto.roleIds) {
            await this.userRoleRepository.delete({ userId: id });
            await this.assignRoles(id, dto.roleIds);
        }

        return this.findOne(id);
    }

    async delete(id: string): Promise<void> {
        const user = await this.findOne(id);

        // Prevent deleting system users
        const userRoles = await this.userRoleRepository.find({
            where: { userId: id },
            relations: ['role'],
        });

        const hasSuperAdmin = userRoles.some(ur => ur.role?.name === 'super_admin');
        if (hasSuperAdmin) {
            throw new BadRequestException('Cannot delete super admin user');
        }

        await this.userRepository.softDelete(id);
    }

    /**
     * Replace the user's roles entirely with the provided roleIds.
     * Validates all roleIds exist before making any changes.
     */
    async setRoles(
        userId: string,
        roleIds: string[],
        assignedBy?: string,
    ): Promise<User> {
        await this.findOne(userId); // ensure user exists

        // Validate all roles exist upfront
        const roles = await this.validateRoleIds(roleIds);

        // Clear existing roles and reassign atomically
        await this.userRoleRepository.delete({ userId });

        for (const role of roles) {
            const userRole = this.userRoleRepository.create({
                userId,
                roleId: role.id,
                assignedBy: assignedBy ?? undefined,
            });
            await this.userRoleRepository.save(userRole);
        }

        return this.findOne(userId);
    }

    /**
     * Add roles to a user without removing existing ones.
     * Skips roles the user already has (no duplicate error).
     */
    async addRoles(
        userId: string,
        roleIds: string[],
        assignedBy?: string,
    ): Promise<User> {
        await this.findOne(userId);

        const roles = await this.validateRoleIds(roleIds);

        // Get current role ids to avoid duplicates
        const existing = await this.userRoleRepository.find({
            where: { userId },
            select: ['roleId'],
        });
        const existingRoleIds = new Set(existing.map((ur) => ur.roleId));

        for (const role of roles) {
            if (!existingRoleIds.has(role.id)) {
                const userRole = this.userRoleRepository.create({
                    userId,
                    roleId: role.id,
                    assignedBy: assignedBy ?? undefined,
                });
                await this.userRoleRepository.save(userRole);
            }
        }

        return this.findOne(userId);
    }

    /**
     * Remove specific roles from a user.
     */
    async removeRoles(userId: string, roleIds: string[]): Promise<User> {
        await this.findOne(userId);

        const roles = await this.validateRoleIds(roleIds);

        for (const role of roles) {
            await this.userRoleRepository.delete({ userId, roleId: role.id });
        }

        return this.findOne(userId);
    }

    /**
     * Get all roles currently assigned to a user.
     */
    async getUserRoles(userId: string): Promise<Role[]> {
        await this.findOne(userId);

        const userRoles = await this.userRoleRepository.find({
            where: { userId },
            relations: ['role'],
        });

        return userRoles.map((ur) => ur.role);
    }

    private async validateRoleIds(roleIds: string[]): Promise<Role[]> {
        const roles: Role[] = [];

        for (const roleId of roleIds) {
            const role = await this.roleRepository.findOne({ where: { id: roleId } });
            if (!role) {
                throw new NotFoundException(`Role with id "${roleId}" not found`);
            }
            roles.push(role);
        }

        return roles;
    }

    async updateAvatar(id: string, avatarUrl: string): Promise<User> {
        const user = await this.findOne(id);
        user.avatarUrl = avatarUrl;
        await this.userRepository.save(user);
        return user;
    }

    async changePassword(id: string, oldPassword: string, newPassword: string): Promise<void> {
        const user = await this.userRepository.findOne({ where: { id } });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        const isValid = await bcrypt.compare(oldPassword, user.passwordHash);
        if (!isValid) {
            throw new BadRequestException('Current password is incorrect');
        }

        user.passwordHash = await bcrypt.hash(newPassword, 10);
        await this.userRepository.save(user);
    }

    private async assertDepartmentExists(departmentId: string): Promise<void> {
        const department = await this.departmentRepository.findOne({ where: { id: departmentId } });
        if (!department) {
            throw new NotFoundException(`Department with id "${departmentId}" not found`);
        }
    }

    private async assignRoles(userId: string, roleIds: string[]): Promise<void> {
        for (const roleId of roleIds) {
            const role = await this.roleRepository.findOne({ where: { id: roleId } });
            if (role) {
                await this.userRoleRepository.save({ userId, roleId });
            }
        }
    }
}