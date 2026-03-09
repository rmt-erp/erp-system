import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import { Role } from '../entities/role.entity';

export interface CreateUserDto {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    roleIds?: string[];
}

export interface UpdateUserDto {
    firstName?: string;
    lastName?: string;
    phone?: string;
    isActive?: boolean;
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
    ) { }

    async findAll(): Promise<User[]> {
        return this.userRepository.find({
            relations: ['userRoles', 'userRoles.role'],
            order: { createdAt: 'DESC' },
        });
    }

    async findOne(id: string): Promise<User> {
        const user = await this.userRepository.findOne({
            where: { id },
            relations: ['userRoles', 'userRoles.role'],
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

        const passwordHash = await bcrypt.hash(dto.password, 10);

        const user = await this.userRepository.save({
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone,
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

    private async assignRoles(userId: string, roleIds: string[]): Promise<void> {
        for (const roleId of roleIds) {
            const role = await this.roleRepository.findOne({ where: { id: roleId } });
            if (role) {
                await this.userRoleRepository.save({ userId, roleId });
            }
        }
    }
}
