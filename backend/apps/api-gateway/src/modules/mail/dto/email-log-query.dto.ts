import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { EmailLogStatus } from '../entities/email-log.entity';

export class EmailLogQueryDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number)
  limit?: number = 20;

  @ApiPropertyOptional({ enum: EmailLogStatus })
  @IsEnum(EmailLogStatus) @IsOptional()
  status?: EmailLogStatus;

  @ApiPropertyOptional({ description: 'Matches subject, recipient, or source title' })
  @IsString() @IsOptional()
  search?: string;

  @ApiPropertyOptional()
  @IsUUID() @IsOptional()
  itineraryId?: string;

  @ApiPropertyOptional({ description: 'Only the emails sent from this booking' })
  @IsUUID() @IsOptional()
  bookingId?: string;

  @ApiPropertyOptional({ enum: ['b2c_customer', 'b2b_agent', 'other'], description: 'Filter to B2B agent sends vs B2C customer/lead sends' })
  @IsString() @IsOptional()
  recipientType?: 'b2c_customer' | 'b2b_agent' | 'other';

  @ApiPropertyOptional()
  @IsUUID() @IsOptional()
  customerId?: string;

  @ApiPropertyOptional()
  @IsUUID() @IsOptional()
  leadId?: string;

  @ApiPropertyOptional()
  @IsUUID() @IsOptional()
  agentId?: string;

  @ApiPropertyOptional({ description: 'Department filter: stay, transport, flight, guide, suppliers, itinerary, agent, customer, vendor, other' })
  @IsString() @IsOptional()
  department?: string;

  @ApiPropertyOptional({ description: 'Super admin only — narrow to the emails one user sent. Ignored for everyone else (they only ever see their own).' })
  @IsUUID() @IsOptional()
  sentByUserId?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  dateFrom?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  dateTo?: string;
}