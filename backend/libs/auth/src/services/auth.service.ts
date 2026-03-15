import { Injectable, UnauthorizedException, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User } from '../entities/user.entity';
import { UserSession } from '../entities/user-session.entity';
import { RegisterDto, LoginDto } from '../dto/auth.dto';

export interface JwtPayload {
    sub: string;
    email: string;
    roles: string[];
}

export interface TokenResponse {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    user: {
        id: string;
        email: string;
        firstName: string;
        lastName: string;
        avatarUrl: string | null;
        roles: string[];
    };
}

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        @InjectRepository(UserSession)
        private readonly sessionRepository: Repository<UserSession>,
        private readonly jwtService: JwtService,
    ) { }

    async validateUser(email: string, password: string): Promise<User | null> {
        const user = await this.userRepository.findOne({
            where: { email },
            relations: ['userRoles', 'userRoles.role'],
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

    async login(loginDto: LoginDto): Promise<TokenResponse> {
        const user = await this.validateUser(loginDto.email, loginDto.password);

        if (!user) {
            throw new UnauthorizedException('Invalid credentials');
        }

        // Update last login
        user.lastLoginAt = new Date();
        await this.userRepository.save(user);

        return this.generateTokens(user);
    }

    async register(registerDto: RegisterDto): Promise<TokenResponse> {
        const existingUser = await this.userRepository.findOne({
            where: { email: registerDto.email },
        });

        if (existingUser) {
            throw new ConflictException('Email already registered');
        }

        const passwordHash = await bcrypt.hash(registerDto.password, 10);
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

        // TODO: Send verification email
        // await this.sendVerificationEmail(savedUser.email, verificationToken);

        return this.generateTokens(savedUser);
    }

    async refreshTokens(refreshToken: string): Promise<TokenResponse> {
        try {
            const payload = this.jwtService.verify(refreshToken, {
                secret: process.env.JWT_REFRESH_SECRET || 'refresh-secret',
            });

            const user = await this.userRepository.findOne({
                where: { id: payload.sub },
                relations: ['userRoles', 'userRoles.role'],
            });

            if (!user || !user.isActive) {
                throw new UnauthorizedException('Invalid refresh token');
            }

            return this.generateTokens(user);
        } catch (error) {
            throw new UnauthorizedException('Invalid refresh token');
        }
    }

    async logout(userId: string, refreshToken: string): Promise<void> {
        const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
        await this.sessionRepository.update(
            { userId, refreshTokenHash },
            { revokedAt: new Date() },
        );
    }

    async getProfile(userId: string): Promise<User> {
        const user = await this.userRepository.findOne({
            where: { id: userId },
            relations: ['userRoles', 'userRoles.role'],
        });

        if (!user) {
            throw new UnauthorizedException('User not found');
        }

        return user;
    }

    // ==========================================
    // Forgot Password
    // ==========================================

    async forgotPassword(email: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({ where: { email } });

        if (!user) {
            // Don't reveal if email exists
            return { message: 'If the email exists, a reset link has been sent' };
        }

        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hour

        user.passwordResetToken = resetToken;
        user.passwordResetExpiry = resetTokenExpiry;
        await this.userRepository.save(user);

        // TODO: Send reset email
        // await this.sendPasswordResetEmail(email, resetToken);
        console.log(`Password reset token for ${email}: ${resetToken}`);

        return { message: 'If the email exists, a reset link has been sent' };
    }

    async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({
            where: { passwordResetToken: token },
        });

        if (!user || !user.passwordResetExpiry || user.passwordResetExpiry < new Date()) {
            throw new BadRequestException('Invalid or expired reset token');
        }

        user.passwordHash = await bcrypt.hash(newPassword, 10);
        user.passwordResetToken = "";
        user.passwordResetExpiry = new Date(0);
        await this.userRepository.save(user);

        return { message: 'Password reset successfully' };
    }

    // ==========================================
    // Email Verification
    // ==========================================

    async sendVerificationEmail(userId: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({ where: { id: userId } });

        if (!user) {
            throw new NotFoundException('User not found');
        }

        if (user.isEmailVerified) {
            return { message: 'Email already verified' };
        }

        const verificationToken = crypto.randomBytes(32).toString('hex');
        user.emailVerificationToken = verificationToken;
        await this.userRepository.save(user);

        // TODO: Send verification email
        // await this.sendVerificationEmail(user.email, verificationToken);
        console.log(`Verification token for ${user.email}: ${verificationToken}`);

        return { message: 'Verification email sent' };
    }

    async verifyEmail(token: string): Promise<{ message: string }> {
        const user = await this.userRepository.findOne({
            where: { emailVerificationToken: token },
        });

        if (!user) {
            throw new BadRequestException('Invalid verification token');
        }

        user.isEmailVerified = true;
        user.emailVerificationToken = "";
        await this.userRepository.save(user);

        return { message: 'Email verified successfully' };
    }

    // ==========================================
    // Token Generation
    // ==========================================

    private async generateTokens(user: User): Promise<TokenResponse> {
        const roles = user.userRoles?.map((ur) => ur.role?.name) || [];

        const payload: JwtPayload = {
            sub: user.id,
            email: user.email,
            roles,
        };

        const accessToken = this.jwtService.sign(payload);
        const refreshToken = this.jwtService.sign(payload, {
            secret: process.env.JWT_REFRESH_SECRET || 'refresh-secret',
            expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
        });

        console.log('console, by me', accessToken, refreshToken, user);

        return {
            accessToken,
            refreshToken,
            expiresIn: 86400, // 1 day in seconds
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
}
