import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * Body for PATCH /users/:id/status — enable or disable a user account.
 */
export class SetUserStatusDto {
    @ApiProperty({
        example: false,
        description: 'true = enable the account, false = disable it (user can no longer sign in)',
    })
    @IsBoolean()
    isActive: boolean;
}

/**
 * Body for POST /users/:id/set-password — super admin sets a user's
 * password directly (no email round-trip).
 *
 * Min length matches the self-service reset flow (ResetPasswordDto in
 * auth.controller.ts). Max 72 because bcrypt silently ignores everything
 * past 72 bytes, which would otherwise make two different long passwords
 * hash identically.
 */
export class SetUserPasswordDto {
    @ApiProperty({ example: 'N3w-Str0ng-Pass', minLength: 8, maxLength: 72 })
    @IsString()
    @MinLength(8, { message: 'Password must be at least 8 characters' })
    @MaxLength(72, { message: 'Password must be at most 72 characters' })
    newPassword: string;
}