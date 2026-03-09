import { Controller, Post, Body, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from '../services/auth.service';
import { Public } from '../decorators/public.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { RegisterDto, LoginDto, RefreshTokenDto } from '../dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) { }

    @Post('register')
    @Public()
    @ApiOperation({ summary: 'Register a new user' })
    register(@Body() registerDto: RegisterDto) {
        return this.authService.register(registerDto);
    }

    @Post('login')
    @Public()
    @ApiOperation({ summary: 'Login with email and password' })
    login(@Body() loginDto: LoginDto) {
        return this.authService.login(loginDto);
    }

    @Post('refresh')
    @Public()
    @ApiOperation({ summary: 'Refresh access token' })
    refreshTokens(@Body() refreshTokenDto: RefreshTokenDto) {
        return this.authService.refreshTokens(refreshTokenDto.refreshToken);
    }

    @Get('profile')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get current user profile' })
    getProfile(@CurrentUser('id') userId: string) {
        return this.authService.getProfile(userId);
    }

    @Post('logout')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Logout and invalidate refresh token' })
    logout(
        @CurrentUser('id') userId: string,
        @Body('refreshToken') refreshToken: string,
    ) {
        return this.authService.logout(userId, refreshToken);
    }

    // ==========================================
    // Forgot Password
    // ==========================================

    @Post('forgot-password')
    @Public()
    @ApiOperation({ summary: 'Request password reset email' })
    forgotPassword(@Body('email') email: string) {
        return this.authService.forgotPassword(email);
    }

    @Post('reset-password')
    @Public()
    @ApiOperation({ summary: 'Reset password with token' })
    resetPassword(@Body() body: { token: string; newPassword: string }) {
        return this.authService.resetPassword(body.token, body.newPassword);
    }

    // ==========================================
    // Email Verification
    // ==========================================

    @Post('send-verification-email')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Resend email verification' })
    sendVerificationEmail(@CurrentUser('id') userId: string) {
        return this.authService.sendVerificationEmail(userId);
    }

    @Get('verify-email/:token')
    @Public()
    @ApiOperation({ summary: 'Verify email with token' })
    verifyEmail(@Param('token') token: string) {
        return this.authService.verifyEmail(token);
    }
}
