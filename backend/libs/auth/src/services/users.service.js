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
exports.UsersService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const bcrypt = require("bcrypt");
const user_entity_1 = require("../entities/user.entity");
const user_role_entity_1 = require("../entities/user-role.entity");
const role_entity_1 = require("../entities/role.entity");
let UsersService = class UsersService {
    constructor(userRepository, userRoleRepository, roleRepository) {
        this.userRepository = userRepository;
        this.userRoleRepository = userRoleRepository;
        this.roleRepository = roleRepository;
    }
    async findAll() {
        return this.userRepository.find({
            relations: ['userRoles', 'userRoles.role'],
            order: { createdAt: 'DESC' },
        });
    }
    async findOne(id) {
        const user = await this.userRepository.findOne({
            where: { id },
            relations: ['userRoles', 'userRoles.role'],
        });
        if (!user) {
            throw new common_1.NotFoundException('User not found');
        }
        return user;
    }
    async create(dto) {
        const existing = await this.userRepository.findOne({
            where: { email: dto.email },
        });
        if (existing) {
            throw new common_1.ConflictException('Email already registered');
        }
        const passwordHash = await bcrypt.hash(dto.password, 10);
        const user = await this.userRepository.save({
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            phone: dto.phone,
        });
        if (dto.roleIds?.length) {
            await this.assignRoles(user.id, dto.roleIds);
        }
        return this.findOne(user.id);
    }
    async update(id, dto) {
        const user = await this.findOne(id);
        if (dto.firstName)
            user.firstName = dto.firstName;
        if (dto.lastName)
            user.lastName = dto.lastName;
        if (dto.phone !== undefined)
            user.phone = dto.phone;
        if (dto.isActive !== undefined)
            user.isActive = dto.isActive;
        await this.userRepository.save(user);
        if (dto.roleIds) {
            await this.userRoleRepository.delete({ userId: id });
            await this.assignRoles(id, dto.roleIds);
        }
        return this.findOne(id);
    }
    async delete(id) {
        const user = await this.findOne(id);
        const userRoles = await this.userRoleRepository.find({
            where: { userId: id },
            relations: ['role'],
        });
        const hasSuperAdmin = userRoles.some(ur => ur.role?.name === 'super_admin');
        if (hasSuperAdmin) {
            throw new common_1.BadRequestException('Cannot delete super admin user');
        }
        await this.userRepository.softDelete(id);
    }
    async setRoles(userId, roleIds, assignedBy) {
        await this.findOne(userId);
        const roles = await this.validateRoleIds(roleIds);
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
    async addRoles(userId, roleIds, assignedBy) {
        await this.findOne(userId);
        const roles = await this.validateRoleIds(roleIds);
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
    async removeRoles(userId, roleIds) {
        await this.findOne(userId);
        const roles = await this.validateRoleIds(roleIds);
        for (const role of roles) {
            await this.userRoleRepository.delete({ userId, roleId: role.id });
        }
        return this.findOne(userId);
    }
    async getUserRoles(userId) {
        await this.findOne(userId);
        const userRoles = await this.userRoleRepository.find({
            where: { userId },
            relations: ['role'],
        });
        return userRoles.map((ur) => ur.role);
    }
    async validateRoleIds(roleIds) {
        const roles = [];
        for (const roleId of roleIds) {
            const role = await this.roleRepository.findOne({ where: { id: roleId } });
            if (!role) {
                throw new common_1.NotFoundException(`Role with id "${roleId}" not found`);
            }
            roles.push(role);
        }
        return roles;
    }
    async updateAvatar(id, avatarUrl) {
        const user = await this.findOne(id);
        user.avatarUrl = avatarUrl;
        await this.userRepository.save(user);
        return user;
    }
    async changePassword(id, oldPassword, newPassword) {
        const user = await this.userRepository.findOne({ where: { id } });
        if (!user) {
            throw new common_1.NotFoundException('User not found');
        }
        const isValid = await bcrypt.compare(oldPassword, user.passwordHash);
        if (!isValid) {
            throw new common_1.BadRequestException('Current password is incorrect');
        }
        user.passwordHash = await bcrypt.hash(newPassword, 10);
        await this.userRepository.save(user);
    }
    async assignRoles(userId, roleIds) {
        for (const roleId of roleIds) {
            const role = await this.roleRepository.findOne({ where: { id: roleId } });
            if (role) {
                await this.userRoleRepository.save({ userId, roleId });
            }
        }
    }
};
exports.UsersService = UsersService;
exports.UsersService = UsersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __param(1, (0, typeorm_1.InjectRepository)(user_role_entity_1.UserRole)),
    __param(2, (0, typeorm_1.InjectRepository)(role_entity_1.Role)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], UsersService);
//# sourceMappingURL=users.service.js.map