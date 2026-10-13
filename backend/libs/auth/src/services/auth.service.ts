import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User } from '../entities/user.entity';
import { UserSession } from '../entities/user-session.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { RegisterDto, LoginDto } from '../dto/auth.dto';
import { NotificationService } from '@app/notification';
import { getAllowedFrontendOrigins, resolveFrontendOrigin } from '@app/common';
import { withImpliedPermissions } from '../utils/role-access';

export interface JwtPayload {
  sub: string;
  email: string;
  roles: string[];
  firstName?: string;
  lastName?: string;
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
    permissions: string[];
  };
}

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  phone: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  roles: string[];
  permissions: string[];
  /** The user's assigned department (Settings → Departments), or null when none. */
  department: { id: string; name: string; code: string } | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(UserSession)
    private readonly sessionRepository: Repository<UserSession>,

    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,

    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly notificationService: NotificationService,
  ) {}

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.userRepository.findOne({
      where: { email },
      relations: ['userRoles', 'userRoles.role'],
    });

    if (!user) return null;

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) return null;

    // Checked AFTER the password so the "disabled" message is only ever shown
    // to someone who knows the correct credentials (no account enumeration),
    // instead of the confusing generic "Invalid credentials".
    if (!user.isActive) {
      throw new UnauthorizedException(
        'Your account has been disabled. Please contact your administrator.',
      );
    }

    return user;
  }

  async login(loginDto: LoginDto): Promise<TokenResponse> {
    const user = await this.validateUser(loginDto.email, loginDto.password);
    if (!user) throw new UnauthorizedException('Invalid credentials');

    user.lastLoginAt = new Date();
    await this.userRepository.save(user);

    return this.generateTokens(user);
  }

  async register(registerDto: RegisterDto): Promise<TokenResponse> {
    const existingUser = await this.userRepository.findOne({
      where: { email: registerDto.email },
    });

    if (existingUser) throw new ConflictException('Email already registered');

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

  async refreshTokens(refreshToken: string): Promise<TokenResponse> {
    try {
      const payload = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });

      const user = await this.userRepository.findOne({
        where: { id: payload.sub },
        relations: ['userRoles', 'userRoles.role'],
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      return this.generateTokens(user);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async logout(userId: string, refreshToken: string): Promise<{ message: string }> {
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    await this.sessionRepository.update(
      { userId, refreshTokenHash },
      { revokedAt: new Date() },
    );
    return { message: 'Logged out successfully' };
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: ['userRoles', 'userRoles.role', 'department'],
    });

    if (!user) throw new UnauthorizedException('User not found');

    const roleNames = user.userRoles
      .map((ur) => ur.role?.name)
      .filter((name): name is string => !!name);

    // DB-granted permissions + those implied by admin-tier roles (e.g.
    // itinerary.unlock for admin / administrator). This is what the
    // frontend's usePermission('itinerary.unlock') reads to decide between
    // the "Verify & Lock" and the "Request Verify & Lock" button, so it must
    // match what PermissionsGuard will actually allow.
    const permissions = withImpliedPermissions(
      roleNames,
      await this.resolvePermissions(user.userRoles.map((ur) => ur.roleId)),
    );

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
      roles: roleNames,
      permissions,
      department: user.department
        ? { id: user.department.id, name: user.department.name, code: user.department.code }
        : null,
    };
  }

  async forgotPassword(
    email: string,
    requestOrigin?: string,
  ): Promise<{ message: string }> {
    const user = await this.userRepository.findOne({ where: { email } });

    // Always return same message to prevent email enumeration
    const message = 'If the email exists, a reset link has been sent';
    if (!user) return { message };

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.passwordResetToken = resetToken;
    user.passwordResetExpiry = new Date(Date.now() + 3_600_000); // 1 hour
    await this.userRepository.save(user);

    const resetLink = this.buildResetLink(resetToken, requestOrigin);

    try {
      await this.notificationService.sendEmail(
        user.email,
        'Reset your password',
        this.buildPasswordResetEmailHtml(user.firstName, resetLink),
        `Hi ${user.firstName || 'there'},\n\nWe received a request to reset your password. ` +
          `Use the link below within the next hour to choose a new password:\n\n${resetLink}\n\n` +
          `If you didn't request this, you can safely ignore this email.`,
      );
      this.logger.log(`Password reset email sent to ${email}`);
    } catch (err) {
      // Don't leak SMTP failures to the caller (would allow email enumeration
      // and expose infra details); just log it server-side.
      this.logger.error(`Failed to send password reset email to ${email}`, (err as Error).stack);
    }

    return { message };
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.userRepository.findOne({
      where: { passwordResetToken: token },
    });

    if (
      !user ||
      !user.passwordResetExpiry ||
      user.passwordResetExpiry < new Date()
    ) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.passwordResetToken = '';
    user.passwordResetExpiry = new Date(0);
    await this.userRepository.save(user);

    return { message: 'Password reset successfully' };
  }

  async sendVerificationEmail(
    userId: string,
    requestOrigin?: string,
  ): Promise<{ message: string }> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.isEmailVerified) return { message: 'Email already verified' };

    const verificationToken = crypto.randomBytes(32).toString('hex');
    user.emailVerificationToken = verificationToken;
    await this.userRepository.save(user);

    const verifyLink = this.buildVerifyLink(verificationToken, requestOrigin);

    try {
      await this.notificationService.sendEmail(
        user.email,
        'Verify your email address',
        `<div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
           <h2 style="color: #111827;">Hi ${user.firstName || 'there'},</h2>
           <p>Please confirm your email address by clicking the link below:</p>
           <p><a href="${verifyLink}" style="color:#2563EB;">${verifyLink}</a></p>
         </div>`,
        `Hi ${user.firstName || 'there'},\n\nPlease verify your email address:\n${verifyLink}`,
      );
    } catch (err) {
      this.logger.error(`Failed to send verification email to ${user.email}`, (err as Error).stack);
    }

    return { message: 'Verification email sent' };
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const user = await this.userRepository.findOne({
      where: { emailVerificationToken: token },
    });

    if (!user) throw new BadRequestException('Invalid verification token');

    user.isEmailVerified = true;
    user.emailVerificationToken = '';
    await this.userRepository.save(user);

    return { message: 'Email verified successfully' };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Resolves which frontend base URL to build a clickable link against.
   *
   * If the request that triggered this (e.g. the browser tab where someone
   * clicked "forgot password") came from a trusted origin — localhost:3005,
   * admin-dev, admin-uat, or whatever FRONTEND_URLS/CORS_ORIGIN configure for
   * this deployment — we link back to that exact origin. Otherwise (no
   * Origin header, or an untrusted one) we fall back to FRONTEND_URL / the
   * first trusted origin, so links never silently point at an attacker-
   * controlled host.
   */
  private resolveFrontendUrl(requestOrigin?: string): string {
    const allowedOrigins = getAllowedFrontendOrigins(this.configService);
    const defaultOrigin = this.configService.get<string>(
      'FRONTEND_URL',
      allowedOrigins[0] ?? 'http://localhost:3005',
    );

    return resolveFrontendOrigin(requestOrigin, allowedOrigins, defaultOrigin);
  }

  private buildResetLink(token: string, requestOrigin?: string): string {
    return `${this.resolveFrontendUrl(requestOrigin)}/reset-password?token=${token}`;
  }

  private buildVerifyLink(token: string, requestOrigin?: string): string {
    return `${this.resolveFrontendUrl(requestOrigin)}/verify-email?token=${token}`;
  }

  private buildPasswordResetEmailHtml(firstName: string, resetLink: string): string {
    return `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
        <h2 style="color: #111827;">Hi ${firstName || 'there'},</h2>
        <p>We received a request to reset the password for your account.</p>
        <p style="margin: 24px 0;">
          <a href="${resetLink}"
             style="background:#2563EB;color:#ffffff;padding:10px 20px;border-radius:6px;
                    text-decoration:none;font-weight:600;display:inline-block;">
            Reset your password
          </a>
        </p>
        <p>Or copy and paste this link into your browser:</p>
        <p style="word-break: break-all;"><a href="${resetLink}" style="color:#2563EB;">${resetLink}</a></p>
        <p>This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
        <p style="color:#6b7280;font-size:12px;margin-top:24px;">
          This is an automated notification — please do not reply to this email.
        </p>
      </div>
    `;
  }

  private async resolvePermissions(roleIds: string[]): Promise<string[]> {
    if (!roleIds.length) return [];

    const rolePermissions = await this.rolePermissionRepository.find({
      where: roleIds.map((roleId) => ({ roleId })),
      relations: ['permission'],
    });

    return [
      ...new Set(
        rolePermissions
          .map((rp) => rp.permission?.name)
          .filter((name): name is string => !!name),
      ),
    ];
  }

  private async generateTokens(user: User): Promise<TokenResponse> {
    const roles = (
      user.userRoles
        ?.map((ur) => ur.role?.name)
        .filter((name): name is string => !!name) ?? []
    );

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      roles,
      firstName: user.firstName,
      lastName: user.lastName,
    };

    const refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(payload, {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn,
      }),
    ]);
    const roleIds = user.userRoles?.map((ur) => ur.roleId) ?? [];
    const permissions = withImpliedPermissions(
      roles,
      await this.resolvePermissions(roleIds),
    );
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
        permissions
      },
    };
  }
}