import { AuthService } from '../services/auth.service';
import { RegisterDto, LoginDto, RefreshTokenDto } from '../dto/auth.dto';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    register(registerDto: RegisterDto): Promise<import("../services/auth.service").TokenResponse>;
    login(loginDto: LoginDto): Promise<import("../services/auth.service").TokenResponse>;
    refreshTokens(refreshTokenDto: RefreshTokenDto): Promise<import("../services/auth.service").TokenResponse>;
    getProfile(userId: string): Promise<import("..").User>;
    logout(userId: string, refreshToken: string): Promise<void>;
    forgotPassword(email: string): Promise<{
        message: string;
    }>;
    resetPassword(body: {
        token: string;
        newPassword: string;
    }): Promise<{
        message: string;
    }>;
    sendVerificationEmail(userId: string): Promise<{
        message: string;
    }>;
    verifyEmail(token: string): Promise<{
        message: string;
    }>;
}
