import { AuthService } from '../services/auth.service';
import { RegisterDto, LoginDto, RefreshTokenDto } from '../dto/auth.dto';
declare class ForgotPasswordDto {
    email: string;
}
declare class ResetPasswordDto {
    token: string;
    newPassword: string;
}
declare class LogoutDto {
    refreshToken: string;
}
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    register(registerDto: RegisterDto): Promise<import("../services/auth.service").TokenResponse>;
    login(loginDto: LoginDto): Promise<import("../services/auth.service").TokenResponse>;
    refreshTokens(refreshTokenDto: RefreshTokenDto): Promise<import("../services/auth.service").TokenResponse>;
    getProfile(userId: string): Promise<import("../services/auth.service").UserProfile>;
    logout(userId: string, dto: LogoutDto): Promise<{
        message: string;
    }>;
    forgotPassword(dto: ForgotPasswordDto): Promise<{
        message: string;
    }>;
    resetPassword(dto: ResetPasswordDto): Promise<{
        message: string;
    }>;
    sendVerificationEmail(userId: string): Promise<{
        message: string;
    }>;
    verifyEmail(token: string): Promise<{
        message: string;
    }>;
}
export {};
//# sourceMappingURL=auth.controller.d.ts.map