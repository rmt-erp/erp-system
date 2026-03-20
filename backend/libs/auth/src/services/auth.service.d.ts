import { JwtService } from "@nestjs/jwt";
import { Repository } from "typeorm";
import { User } from "../entities/user.entity";
import { UserSession } from "../entities/user-session.entity";
import { RegisterDto, LoginDto } from "../dto/auth.dto";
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
export declare class AuthService {
    private readonly userRepository;
    private readonly sessionRepository;
    private readonly jwtService;
    constructor(userRepository: Repository<User>, sessionRepository: Repository<UserSession>, jwtService: JwtService);
    validateUser(email: string, password: string): Promise<User | null>;
    login(loginDto: LoginDto): Promise<TokenResponse>;
    register(registerDto: RegisterDto): Promise<TokenResponse>;
    refreshTokens(refreshToken: string): Promise<TokenResponse>;
    logout(userId: string, refreshToken: string): Promise<void>;
    getProfile(userId: string): Promise<User>;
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
    private generateTokens;
}
