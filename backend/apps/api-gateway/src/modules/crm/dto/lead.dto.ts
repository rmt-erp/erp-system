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
    @ApiPropertyOptional({ enum: LeadStatus, description: 'Single status (kept for backward compatibility)' })
    @IsEnum(LeadStatus)
    @IsOptional()
    status?: LeadStatus;

    @ApiPropertyOptional({ enum: LeadTemperature, description: 'Single temperature (kept for backward compatibility)' })
    @IsEnum(LeadTemperature)
    @IsOptional()
    temperature?: LeadTemperature;

    @ApiPropertyOptional({ enum: LeadSource, description: 'Single source (kept for backward compatibility)' })
    @IsEnum(LeadSource)
    @IsOptional()
    source?: LeadSource;

    @ApiPropertyOptional({ description: 'Comma-separated list of statuses, e.g. "new,contacted,qualified"' })
    @IsString()
    @IsOptional()
    statuses?: string;

    @ApiPropertyOptional({ description: 'Comma-separated list of temperatures, e.g. "hot,warm"' })
    @IsString()
    @IsOptional()
    temperatures?: string;

    @ApiPropertyOptional({ description: 'Comma-separated list of sources' })
    @IsString()
    @IsOptional()
    sources?: string;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    assignedTo?: string;

    @ApiPropertyOptional({ description: 'Only leads with no owner assigned' })
    @IsOptional()
    unassigned?: boolean;

    @ApiPropertyOptional({
        enum: ['overdue', 'today', 'this_week', 'no_followup'],
        description: 'Convenience filter for the "Follow-up" section of the sidebar',
    })
    @IsString()
    @IsOptional()
    followUp?: 'overdue' | 'today' | 'this_week' | 'no_followup';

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

    @ApiPropertyOptional({ enum: ['createdAt', 'nextFollowUpDate', 'updatedAt', 'firstName'], default: 'createdAt' })
    @IsString()
    @IsOptional()
    sortBy?: 'createdAt' | 'nextFollowUpDate' | 'updatedAt' | 'firstName' = 'createdAt';

    @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
    @IsString()
    @IsOptional()
    sortOrder?: 'ASC' | 'DESC' = 'DESC';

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

export class BulkLeadIdsDto {
    @ApiProperty({ type: [String] })
    @IsArray()
    @IsUUID('4', { each: true })
    ids: string[];
}

export class BulkAssignDto extends BulkLeadIdsDto {
    @ApiProperty()
    @IsUUID()
    assignedTo: string;
}

export class BulkTemperatureDto extends BulkLeadIdsDto {
    @ApiProperty({ enum: LeadTemperature })
    @IsEnum(LeadTemperature)
    temperature: LeadTemperature;
}

export class BulkStatusDto extends BulkLeadIdsDto {
    @ApiProperty({ enum: LeadStatus })
    @IsEnum(LeadStatus)
    status: LeadStatus;
}