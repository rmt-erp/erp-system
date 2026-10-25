import { IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Body for PATCH /users/me — a signed-in user editing their OWN personal details.
 *
 * Deliberately limited to first name, last name and phone. Anything else
 * (email, roles, department, isActive …) is rejected by the global
 * ValidationPipe (forbidNonWhitelisted) because it is not declared here, so this
 * endpoint can never be used to change access rights. Those stay behind
 * `users.manage` on PATCH /users/:id.
 */
export class UpdateOwnProfileDto {
    @ApiPropertyOptional({ example: 'Sita' })
    @IsOptional()
    @IsString()
    @MaxLength(100, { message: 'First name must be at most 100 characters' })
    @Matches(/\S/, { message: 'First name cannot be empty' })
    firstName?: string;

    @ApiPropertyOptional({ example: 'Sharma' })
    @IsOptional()
    @IsString()
    @MaxLength(100, { message: 'Last name must be at most 100 characters' })
    @Matches(/\S/, { message: 'Last name cannot be empty' })
    lastName?: string;

    @ApiPropertyOptional({ example: '9800000000', description: 'Exactly 10 digits, or empty to clear it' })
    @ValidateIf((o: UpdateOwnProfileDto) => o.phone !== undefined && o.phone !== null && o.phone !== '')
    @IsString()
    @Matches(/^\d{10}$/, { message: 'Phone number must be exactly 10 digits' })
    @IsOptional()
    phone?: string;
}