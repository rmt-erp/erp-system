import { Injectable, NotFoundException, ConflictException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import { Role } from '../entities/role.entity';
import { Department } from '../../../../apps/api-gateway/src/modules/departments/entities/department.entity';
import { NotificationService } from '@app/notification';
import { getAllowedFrontendOrigins, resolveFrontendOrigin } from '@app/common';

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
    private readonly logger = new Logger(UsersService.name);

    constructor(
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(UserRole)
        private readonly userRoleRepository: Repository<UserRole>,
        @InjectRepository(Role)
        private readonly roleRepository: Repository<Role>,
        @InjectRepository(Department)
        private readonly departmentRepository: Repository<Department>,
        private readonly configService: ConfigService,
        private readonly notificationService: NotificationService,
    ) { }

    async findAll(): Promise<User[]> {
        return this.userRepository.find({
            relations: ['userRoles', 'userRoles.role', 'department'],
            order: { createdAt: 'DESC' },
        });
    }

    /**
     * Lightweight, no-permission-gated directory used by @mention pickers
     * (comment composers on itineraries/costing sheet/bookings) — any
     * authenticated user needs to be able to look up who they can tag,
     * regardless of whether they hold `users.view` (see
     * UsersController#findMentionable). Deliberately returns only the
     * fields a mention needs, never role/permission data.
     */
    async findMentionable(): Promise<Pick<User, 'id' | 'firstName' | 'lastName' | 'email' | 'avatarUrl'>[]> {
        return this.userRepository.find({
            where: { isActive: true },
            select: ['id', 'firstName', 'lastName', 'email', 'avatarUrl'],
            order: { firstName: 'ASC' },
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
        // Make sure the user exists (throws NotFoundException otherwise).
        await this.findOne(id);

        if (dto.departmentId) {
            await this.assertDepartmentExists(dto.departmentId);
        }

        // IMPORTANT: use a targeted repository.update() with a plain object
        // instead of loading the entity (with its `department` relation
        // already populated) and calling `.save()`. `User` maps both a
        // scalar `departmentId` column AND a `department` relation to the
        // same `department_id` DB column. If the entity is fetched with the
        // `department` relation eagerly loaded (as findOne() does) and you
        // only mutate the scalar `departmentId` before calling save(),
        // TypeORM recomputes the foreign key from the *stale* `department`
        // relation object already attached to the entity and silently
        // overwrites your change — so department updates were being
        // dropped while plain columns (firstName/lastName/phone) saved
        // fine. repository.update() issues a direct UPDATE with only the
        // given columns, avoiding that relation-vs-scalar conflict.
        const updatePayload: Partial<User> = {};
        if (dto.firstName !== undefined) updatePayload.firstName = dto.firstName;
        if (dto.lastName !== undefined) updatePayload.lastName = dto.lastName;
        if (dto.phone !== undefined) updatePayload.phone = dto.phone;
        if (dto.isActive !== undefined) updatePayload.isActive = dto.isActive;
        if (dto.departmentId !== undefined) updatePayload.departmentId = dto.departmentId; // null clears the assignment

        if (Object.keys(updatePayload).length > 0) {
            await this.userRepository.update(id, updatePayload);
        }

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
     * Admin-triggered password reset. Generates a fresh reset token (reusing
     * the same passwordResetToken/passwordResetExpiry flow as self-service
     * "forgot password"), saves it, and emails the user a reset link.
     *
     * The email itself is sent via NotificationService, which is backed by
     * the SMTP_* environment variables (e.g. a Gmail address + Google App
     * Password) already configured for the app — no separate credential
     * setup is required here.
     */
    async resetPassword(id: string, requestOrigin?: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({ where: { id } });
        if (!user) {
            throw new NotFoundException('User not found');
        }

        const resetToken = crypto.randomBytes(32).toString('hex');
        user.passwordResetToken = resetToken;
        user.passwordResetExpiry = new Date(Date.now() + 3_600_000); // 1 hour
        await this.userRepository.save(user);

        // Link back to whichever trusted frontend (localhost:3005, admin-dev,
        // admin-uat) the admin actually made this request from, instead of a
        // hardcoded URL that only matches one environment.
        const allowedOrigins = getAllowedFrontendOrigins(this.configService);
        const defaultOrigin = this.configService.get<string>(
            'FRONTEND_URL',
            allowedOrigins[0] ?? 'http://localhost:3005',
        );
        const frontendUrl = resolveFrontendOrigin(requestOrigin, allowedOrigins, defaultOrigin);
        const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;

        try {
            await this.notificationService.sendEmail(
                user.email,
                'Your password has been reset by an administrator',
                `<div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
                   <h2 style="color: #111827;">Hi ${user.firstName || 'there'},</h2>
                   <p>A system administrator has requested a password reset for your account.</p>
                   <p style="margin: 24px 0;">
                     <a href="${resetLink}"
                        style="background:#2563EB;color:#ffffff;padding:10px 20px;border-radius:6px;
                               text-decoration:none;font-weight:600;display:inline-block;">
                       Set a new password
                     </a>
                   </p>
                   <p>Or copy and paste this link into your browser:</p>
                   <p style="word-break: break-all;"><a href="${resetLink}" style="color:#2563EB;">${resetLink}</a></p>
                   <p>This link expires in 1 hour. If you weren't expecting this, please contact your administrator.</p>
                   <p style="color:#6b7280;font-size:12px;margin-top:24px;">
                     This is an automated notification — please do not reply to this email.
                   </p>
                 </div>`,
                `Hi ${user.firstName || 'there'},\n\nA system administrator has requested a password reset ` +
                    `for your account. Use the link below within the next hour to set a new password:\n\n${resetLink}`,
            );
            this.logger.log(`Admin-triggered password reset email sent to ${user.email}`);
        } catch (err) {
            this.logger.error(
                `Failed to send admin-triggered reset email to ${user.email}`,
                (err as Error).stack,
            );
            throw new BadRequestException(
                'Password reset was generated but the email could not be sent. Check SMTP configuration.',
            );
        }

        return { message: `Password reset email sent to ${user.email}` };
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