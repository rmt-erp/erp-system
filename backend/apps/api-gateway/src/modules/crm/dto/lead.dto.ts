import { IsString, IsEmail, IsOptional, IsNumber, IsEnum, IsArray, IsDateString, IsUUID, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { LeadSource, LeadStatus, LeadTemperature } from '../entities/lead.entity';

export class CreateLeadDto {
    @ApiProperty({ example: 'John' })
    @IsString()
    firstName: string;

    @ApiPropertyOptional({ example: 'Doe' })
    @IsString()
    @IsOptional()
    lastName?: string;

    @ApiPropertyOptional({ example: 'john@example.com' })
    @IsEmail()
    @IsOptional()
    email?: string;

    @ApiPropertyOptional({ example: '+1234567890' })
    @IsString()
    @IsOptional()
    phone?: string;

    @ApiPropertyOptional({ enum: LeadSource })
    @IsEnum(LeadSource)
    @IsOptional()
    source?: LeadSource;

    @ApiPropertyOptional({ example: 'Thailand' })
    @IsString()
    @IsOptional()
    destination?: string;

    @ApiPropertyOptional({ example: 'Beach Holiday Package' })
    @IsString()
    @IsOptional()
    packageInterest?: string;

    @ApiPropertyOptional({ example: '2024-06-01' })
    @IsDateString()
    @IsOptional()
    travelDateFrom?: string;

    @ApiPropertyOptional({ example: '2024-06-10' })
    @IsDateString()
    @IsOptional()
    travelDateTo?: string;

    @ApiPropertyOptional({ example: 2 })
    @IsNumber()
    @IsOptional()
    @Min(1)
    adultsCount?: number;

    @ApiPropertyOptional({ example: 1 })
    @IsNumber()
    @IsOptional()
    @Min(0)
    childrenCount?: number;

    @ApiPropertyOptional({ example: 0 })
    @IsNumber()
    @IsOptional()
    @Min(0)
    infantsCount?: number;

    @ApiPropertyOptional({ example: 1000 })
    @IsNumber()
    @IsOptional()
    budgetMin?: number;

    @ApiPropertyOptional({ example: 5000 })
    @IsNumber()
    @IsOptional()
    budgetMax?: number;

    @ApiPropertyOptional({ example: 'USD' })
    @IsString()
    @IsOptional()
    currency?: string;

    @ApiPropertyOptional({ example: 'Vegetarian meals required' })
    @IsString()
    @IsOptional()
    specialRequirements?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    notes?: string;

    @ApiPropertyOptional({ type: [String] })
    @IsArray()
    @IsOptional()
    tags?: string[];
}

export class UpdateLeadDto extends PartialType(CreateLeadDto) {
    @ApiPropertyOptional({ enum: LeadStatus })
    @IsEnum(LeadStatus)
    @IsOptional()
    status?: LeadStatus;

    @ApiPropertyOptional({ enum: LeadTemperature })
    @IsEnum(LeadTemperature)
    @IsOptional()
    temperature?: LeadTemperature;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    assignedTo?: string;

    @ApiPropertyOptional()
    @IsDateString()
    @IsOptional()
    nextFollowUpDate?: string;
}

export class LeadFilterDto {
    @ApiPropertyOptional({ enum: LeadStatus })
    @IsEnum(LeadStatus)
    @IsOptional()
    status?: LeadStatus;

    @ApiPropertyOptional({ enum: LeadTemperature })
    @IsEnum(LeadTemperature)
    @IsOptional()
    temperature?: LeadTemperature;

    @ApiPropertyOptional({ enum: LeadSource })
    @IsEnum(LeadSource)
    @IsOptional()
    source?: LeadSource;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    assignedTo?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    search?: string;

    @ApiPropertyOptional()
    @IsDateString()
    @IsOptional()
    fromDate?: string;

    @ApiPropertyOptional()
    @IsDateString()
    @IsOptional()
    toDate?: string;

    @ApiPropertyOptional({ default: 1 })
    @Type(() => Number)
    @IsNumber()
    @IsOptional()
    page?: number = 1;

    @ApiPropertyOptional({ default: 20 })
    @Type(() => Number)
    @IsNumber()
    @IsOptional()
    limit?: number = 20;
}
