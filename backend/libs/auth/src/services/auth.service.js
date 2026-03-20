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
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const user_entity_1 = require("../entities/user.entity");
const user_session_entity_1 = require("../entities/user-session.entity");
let AuthService = class AuthService {
    constructor(userRepository, sessionRepository, jwtService) {
        this.userRepository = userRepository;
        this.sessionRepository = sessionRepository;
        this.jwtService = jwtService;
    }
    async validateUser(email, password) {
        const user = await this.userRepository.findOne({
            where: { email },
            relations: ["userRoles", "userRoles.role"],
        });
        if (!user || !user.isActive) {
            return null;
        }
        const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordValid) {
            return null;
        }
        return user;
    }
    async login(loginDto) {
        const user = await this.validateUser(loginDto.email, loginDto.password);
        if (!user) {
            throw new common_1.UnauthorizedException("Invalid credentials");
        }
        user.lastLoginAt = new Date();
        await this.userRepository.save(user);
        return this.generateTokens(user);
    }
    async register(registerDto) {
        const existingUser = await this.userRepository.findOne({
            where: { email: registerDto.email },
        });
        if (existingUser) {
            throw new common_1.ConflictException("Email already registered");
        }
        const passwordHash = await bcrypt.hash(registerDto.password, 10);
        const verificationToken = crypto.randomBytes(32).toString("hex");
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
                secret: process.env.JWT_REFRESH_SECRET || "refresh-secret",
            });
            const user = await this.userRepository.findOne({
                where: { id: payload.sub },
                relations: ["userRoles", "userRoles.role"],
            });
            if (!user || !user.isActive) {
                throw new common_1.UnauthorizedException("Invalid refresh token");
            }
            return this.generateTokens(user);
        }
        catch (error) {
            throw new common_1.UnauthorizedException("Invalid refresh token");
        }
    }
    async logout(userId, refreshToken) {
        const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
        await this.sessionRepository.update({ userId, refreshTokenHash }, { revokedAt: new Date() });
    }
    async getProfile(userId) {
        const user = await this.userRepository.findOne({
            where: { id: userId },
            relations: ["userRoles", "userRoles.role"],
        });
        if (!user) {
            throw new common_1.UnauthorizedException("User not found");
        }
        return user;
    }
    async forgotPassword(email) {
        const user = await this.userRepository.findOne({ where: { email } });
        if (!user) {
            return { message: "If the email exists, a reset link has been sent" };
        }
        const resetToken = crypto.randomBytes(32).toString("hex");
        const resetTokenExpiry = new Date(Date.now() + 3600000);
        user.passwordResetToken = resetToken;
        user.passwordResetExpiry = resetTokenExpiry;
        await this.userRepository.save(user);
        console.log(`Password reset token for ${email}: ${resetToken}`);
        return { message: "If the email exists, a reset link has been sent" };
    }
    async resetPassword(token, newPassword) {
        const user = await this.userRepository.findOne({
            where: { passwordResetToken: token },
        });
        if (!user ||
            !user.passwordResetExpiry ||
            user.passwordResetExpiry < new Date()) {
            throw new common_1.BadRequestException("Invalid or expired reset token");
        }
        user.passwordHash = await bcrypt.hash(newPassword, 10);
        user.passwordResetToken = "";
        user.passwordResetExpiry = new Date(0);
        await this.userRepository.save(user);
        return { message: "Password reset successfully" };
    }
    async sendVerificationEmail(userId) {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) {
            throw new common_1.NotFoundException("User not found");
        }
        if (user.isEmailVerified) {
            return { message: "Email already verified" };
        }
        const verificationToken = crypto.randomBytes(32).toString("hex");
        user.emailVerificationToken = verificationToken;
        await this.userRepository.save(user);
        console.log(`Verification token for ${user.email}: ${verificationToken}`);
        return { message: "Verification email sent" };
    }
    async verifyEmail(token) {
        const user = await this.userRepository.findOne({
            where: { emailVerificationToken: token },
        });
        if (!user) {
            throw new common_1.BadRequestException("Invalid verification token");
        }
        user.isEmailVerified = true;
        user.emailVerificationToken = "";
        await this.userRepository.save(user);
        return { message: "Email verified successfully" };
    }
    async generateTokens(user) {
        const roles = user.userRoles?.map((ur) => ur.role?.name) || [];
        const payload = {
            sub: user.id,
            email: user.email,
            roles,
            firstName: user.firstName,
            lastName: user.lastName,
        };
        const accessToken = this.jwtService.sign(payload);
        const refreshToken = this.jwtService.sign(payload, {
            secret: process.env.JWT_REFRESH_SECRET || "refresh-secret",
            expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
        });
        console.log("console, by me", accessToken, refreshToken, user);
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
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __param(1, (0, typeorm_1.InjectRepository)(user_session_entity_1.UserSession)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        jwt_1.JwtService])
], AuthService);
//# sourceMappingURL=auth.service.js.map