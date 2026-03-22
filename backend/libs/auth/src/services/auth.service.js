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
var AuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const config_1 = require("@nestjs/config");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const user_entity_1 = require("../entities/user.entity");
const user_session_entity_1 = require("../entities/user-session.entity");
const role_permission_entity_1 = require("../entities/role-permission.entity");
let AuthService = AuthService_1 = class AuthService {
    constructor(userRepository, sessionRepository, rolePermissionRepository, jwtService, configService) {
        this.userRepository = userRepository;
        this.sessionRepository = sessionRepository;
        this.rolePermissionRepository = rolePermissionRepository;
        this.jwtService = jwtService;
        this.configService = configService;
        this.logger = new common_1.Logger(AuthService_1.name);
    }
    async validateUser(email, password) {
        const user = await this.userRepository.findOne({
            where: { email },
            relations: ['userRoles', 'userRoles.role'],
        });
        if (!user || !user.isActive)
            return null;
        const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordValid)
            return null;
        return user;
    }
    async login(loginDto) {
        const user = await this.validateUser(loginDto.email, loginDto.password);
        if (!user)
            throw new common_1.UnauthorizedException('Invalid credentials');
        user.lastLoginAt = new Date();
        await this.userRepository.save(user);
        return this.generateTokens(user);
    }
    async register(registerDto) {
        const existingUser = await this.userRepository.findOne({
            where: { email: registerDto.email },
        });
        if (existingUser)
            throw new common_1.ConflictException('Email already registered');
        const passwordHash = await bcrypt.hash(registerDto.password, 12);
        const verificationToken = crypto.randomBytes(32).toString('hex');
        const user = this.userRepository.create({
            email: registerDto.email,
            passwordHash,
            firstName: registerDto.firstName,
            lastName: registerDto.lastName,
            phone: registerDto.phone,
            emailVerificationToken: verificationToken,
        });
        const savedUser = await this.userRepository.save(user);
        return this.generateTokens(savedUser);
    }
    async refreshTokens(refreshToken) {
        try {
            const payload = this.jwtService.verify(refreshToken, {
                secret: this.configService.getOrThrow('JWT_REFRESH_SECRET'),
            });
            const user = await this.userRepository.findOne({
                where: { id: payload.sub },
                relations: ['userRoles', 'userRoles.role'],
            });
            if (!user || !user.isActive) {
                throw new common_1.UnauthorizedException('Invalid refresh token');
            }
            return this.generateTokens(user);
        }
        catch {
            throw new common_1.UnauthorizedException('Invalid refresh token');
        }
    }
    async logout(userId, refreshToken) {
        const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
        await this.sessionRepository.update({ userId, refreshTokenHash }, { revokedAt: new Date() });
        return { message: 'Logged out successfully' };
    }
    async getProfile(userId) {
        const user = await this.userRepository.findOne({
            where: { id: userId },
            relations: ['userRoles', 'userRoles.role'],
        });
        if (!user)
            throw new common_1.UnauthorizedException('User not found');
        const permissions = await this.resolvePermissions(user.userRoles.map((ur) => ur.roleId));
        return {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            avatarUrl: user.avatarUrl,
            phone: user.phone,
            isActive: user.isActive,
            isEmailVerified: user.isEmailVerified,
            lastLoginAt: user.lastLoginAt,
            createdAt: user.createdAt,
            roles: user.userRoles
                .map((ur) => ur.role?.name)
                .filter((name) => !!name),
            permissions,
        };
    }
    async forgotPassword(email) {
        const user = await this.userRepository.findOne({ where: { email } });
        const message = 'If the email exists, a reset link has been sent';
        if (!user)
            return { message };
        const resetToken = crypto.randomBytes(32).toString('hex');
        user.passwordResetToken = resetToken;
        user.passwordResetExpiry = new Date(Date.now() + 3_600_000);
        await this.userRepository.save(user);
        this.logger.debug(`Password reset token for ${email}: ${resetToken}`);
        return { message };
    }
    async resetPassword(token, newPassword) {
        const user = await this.userRepository.findOne({
            where: { passwordResetToken: token },
        });
        if (!user ||
            !user.passwordResetExpiry ||
            user.passwordResetExpiry < new Date()) {
            throw new common_1.BadRequestException('Invalid or expired reset token');
        }
        user.passwordHash = await bcrypt.hash(newPassword, 12);
        user.passwordResetToken = '';
        user.passwordResetExpiry = new Date(0);
        await this.userRepository.save(user);
        return { message: 'Password reset successfully' };
    }
    async sendVerificationEmail(userId) {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user)
            throw new common_1.NotFoundException('User not found');
        if (user.isEmailVerified)
            return { message: 'Email already verified' };
        const verificationToken = crypto.randomBytes(32).toString('hex');
        user.emailVerificationToken = verificationToken;
        await this.userRepository.save(user);
        this.logger.debug(`Verification token for ${user.email}: ${verificationToken}`);
        return { message: 'Verification email sent' };
    }
    async verifyEmail(token) {
        const user = await this.userRepository.findOne({
            where: { emailVerificationToken: token },
        });
        if (!user)
            throw new common_1.BadRequestException('Invalid verification token');
        user.isEmailVerified = true;
        user.emailVerificationToken = '';
        await this.userRepository.save(user);
        return { message: 'Email verified successfully' };
    }
    async resolvePermissions(roleIds) {
        if (!roleIds.length)
            return [];
        const rolePermissions = await this.rolePermissionRepository.find({
            where: roleIds.map((roleId) => ({ roleId })),
            relations: ['permission'],
        });
        return [
            ...new Set(rolePermissions
                .map((rp) => rp.permission?.name)
                .filter((name) => !!name)),
        ];
    }
    async generateTokens(user) {
        const roles = (user.userRoles
            ?.map((ur) => ur.role?.name)
            .filter((name) => !!name) ?? []);
        const payload = {
            sub: user.id,
            email: user.email,
            roles,
            firstName: user.firstName,
            lastName: user.lastName,
        };
        const refreshSecret = this.configService.getOrThrow('JWT_REFRESH_SECRET');
        const refreshExpiresIn = this.configService.get('JWT_REFRESH_EXPIRES_IN', '7d');
        const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(payload),
            this.jwtService.signAsync(payload, {
                secret: refreshSecret,
                expiresIn: refreshExpiresIn,
            }),
        ]);
        return {
            accessToken,
            refreshToken,
            expiresIn: 86400,
            user: {
                id: user.id,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                avatarUrl: user.avatarUrl,
                roles,
            },
        };
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = AuthService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __param(1, (0, typeorm_1.InjectRepository)(user_session_entity_1.UserSession)),
    __param(2, (0, typeorm_1.InjectRepository)(role_permission_entity_1.RolePermission)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        jwt_1.JwtService,
        config_1.ConfigService])
], AuthService);
//# sourceMappingURL=auth.service.js.map