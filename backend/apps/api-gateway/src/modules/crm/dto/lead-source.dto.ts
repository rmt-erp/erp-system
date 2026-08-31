import { IsString, IsOptional, IsBoolean, IsNumber, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateLeadSourceDto {
    @ApiProperty({ example: 'Agent' })
    @IsString()
    @MinLength(1)
    name: string;

    @ApiPropertyOptional({
        description: 'Mark this source as the "Agent" source — default-selected on the Lead form and reveals the Agent picker.',
        default: false,
    })
    @IsBoolean()
    @IsOptional()
    isAgentSource?: boolean;

    @ApiPropertyOptional()
    @IsNumber()
    @IsOptional()
    sortOrder?: number;
}

export class UpdateLeadSourceDto {
    @ApiPropertyOptional()
    @IsString()
    @MinLength(1)
    @IsOptional()
    name?: string;

    @ApiPropertyOptional()
    @IsBoolean()
    @IsOptional()
    isAgentSource?: boolean;

    @ApiPropertyOptional()
    @IsNumber()
    @IsOptional()
    sortOrder?: number;

    @ApiPropertyOptional()
    @IsBoolean()
    @IsOptional()
    isActive?: boolean;
}