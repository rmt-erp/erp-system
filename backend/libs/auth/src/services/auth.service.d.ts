import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserSession } from '../entities/user-session.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { RegisterDto, LoginDto } from '../dto/auth.dto';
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
}
export declare class AuthService {
    private readonly userRepository;
    private readonly sessionRepository;
    private readonly rolePermissionRepository;
    private readonly jwtService;
    private readonly configService;
    private readonly logger;
    constructor(userRepository: Repository<User>, sessionRepository: Repository<UserSession>, rolePermissionRepository: Repository<RolePermission>, jwtService: JwtService, configService: ConfigService);
    validateUser(email: string, password: string): Promise<User | null>;
    login(loginDto: LoginDto): Promise<TokenResponse>;
    register(registerDto: RegisterDto): Promise<TokenResponse>;
    refreshTokens(refreshToken: string): Promise<TokenResponse>;
    logout(userId: string, refreshToken: string): Promise<{
        message: string;
    }>;
    getProfile(userId: string): Promise<UserProfile>;
    forgotPassword(email: string): Promise<{
        message: string;
    }>;
    resetPassword(token: string, newPassword: string): Promise<{
        message: string;
    }>;
    sendVerificationEmail(userId: string): Promise<{
        message: string;
    }>;
    verifyEmail(token: string): Promise<{
        message: string;
    }>;
    private resolvePermissions;
    private generateTokens;
}
//# sourceMappingURL=auth.service.d.ts.map