import { IsString, IsEmail, IsOptional, IsNumber, IsEnum, IsArray, IsDateString, IsUUID, Min, ValidateNested, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { LeadSource, LeadStatus, LeadTemperature } from '../entities/lead.entity';
import { GuestGender, GuestRelationship, GuestVisaStatus, GuestRoomSharingPreference } from '../entities/lead-guest.entity';

/** One guest/pax attached to the lead — mirrors LeadGuest entity. */
export class CreateLeadGuestDto {
    @ApiProperty({ example: 'Jane Doe' })
    @IsString()
    fullName: string;

    @ApiPropertyOptional({ example: '1990-05-14' })
    @IsDateString()
    @IsOptional()
    dateOfBirth?: string;

    @ApiPropertyOptional({ enum: GuestGender })
    @IsEnum(GuestGender)
    @IsOptional()
    gender?: GuestGender;

    @ApiPropertyOptional({ enum: GuestRelationship })
    @IsEnum(GuestRelationship)
    @IsOptional()
    relationship?: GuestRelationship;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    nationality?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    passportNumber?: string;

    @ApiPropertyOptional({ example: '2030-01-01' })
    @IsDateString()
    @IsOptional()
    passportExpiryDate?: string;

    @ApiPropertyOptional({ description: 'URL returned by POST /crm/leads/upload/passport-scan' })
    @IsString()
    @IsOptional()
    passportScanUrl?: string;

    @ApiPropertyOptional({ enum: GuestVisaStatus })
    @IsEnum(GuestVisaStatus)
    @IsOptional()
    visaStatus?: GuestVisaStatus;

    @ApiPropertyOptional({ example: 'Vegetarian' })
    @IsString()
    @IsOptional()
    dietaryPreference?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    medicalCondition?: string;

    @ApiPropertyOptional({ enum: GuestRoomSharingPreference })
    @IsEnum(GuestRoomSharingPreference)
    @IsOptional()
    roomSharingPreference?: GuestRoomSharingPreference;

    @ApiPropertyOptional({ description: 'Name of the other guest they are sharing a room with, if any.' })
    @IsString()
    @IsOptional()
    roomSharingWith?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    frequentFlyerNumber?: string;
}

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

    @ApiPropertyOptional({ example: '+1234567890', description: 'Mobile / WhatsApp number, if different from phone.' })
    @IsString()
    @IsOptional()
    alternatePhone?: string;

    @ApiPropertyOptional({ example: 'Acme Corporate Travel', description: 'For B2B leads — travel agents, corporates.' })
    @IsString()
    @IsOptional()
    companyName?: string;

    @ApiPropertyOptional({ example: 'Nepali' })
    @IsString()
    @IsOptional()
    nationality?: string;

    @ApiPropertyOptional({ example: 'English' })
    @IsString()
    @IsOptional()
    preferredLanguage?: string;

    @ApiPropertyOptional({ enum: ['call', 'email', 'whatsapp'] })
    @IsIn(['call', 'email', 'whatsapp'])
    @IsOptional()
    preferredContactMethod?: 'call' | 'email' | 'whatsapp';

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    address?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    city?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    country?: string;

    @ApiPropertyOptional({
        type: [CreateLeadGuestDto],
        description: 'One entry per guest/pax (adults + children + infants). Replaces any existing guests on update.',
    })
    @IsArray()
    @IsOptional()
    @ValidateNested({ each: true })
    @Type(() => CreateLeadGuestDto)
    guests?: CreateLeadGuestDto[];

    @ApiPropertyOptional({
        enum: LeadSource,
        description: '@deprecated — use sourceId instead. Kept for older API clients; ignored when sourceId is also sent.',
    })
    @IsEnum(LeadSource)
    @IsOptional()
    source?: LeadSource;

    @ApiPropertyOptional({
        description: 'ID of a lead source from the manageable lead-sources list (GET /crm/lead-sources). Preferred over `source`.',
    })
    @IsUUID()
    @IsOptional()
    sourceId?: string;

    @ApiPropertyOptional({
        description: 'ID of an inventory agent (GET /inventory/agents). Set when the selected lead source is the "Agent" source.',
    })
    @IsUUID()
    @IsOptional()
    agentId?: string;

    @ApiPropertyOptional({
        description:
            'ID of an existing (user-created) Itinerary to link this lead to. When set, ' +
            'destination/packageInterest/travelDateFrom/travelDateTo are derived from the ' +
            'itinerary automatically — they are no longer accepted as free-text input here.',
    })
    @IsUUID()
    @IsOptional()
    itineraryId?: string;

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

    @ApiPropertyOptional({ description: 'Set true to unlink the currently-linked itinerary (clears destination/dates too).' })
    @IsOptional()
    unlinkItinerary?: boolean;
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