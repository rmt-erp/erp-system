import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const TICKETING_SECTOR_CLASSES = ['stol', 'international', 'other'] as const;

/** PUT bookings/:bookingId/ticketing/:lineKey */
export class SaveTicketingLineDto {
  @ApiPropertyOptional({ description: 'Passenger Name Record' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  pnr?: string | null;

  @ApiPropertyOptional({ description: 'ACTUAL ticketed fare. Typed in by Ticketing — never linked to the costing portal.' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  actualFare?: number | null;

  @ApiPropertyOptional({ example: 'USD' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  fareCurrency?: string;

  @ApiPropertyOptional({ description: 'Ticketing time limit (ISO date-time). The reminder goes out 5 days before.' })
  @IsOptional()
  @IsISO8601()
  ticketingTimeLimit?: string | null;

  @ApiPropertyOptional({ enum: TICKETING_SECTOR_CLASSES, description: 'Override the detected sector class.' })
  @IsOptional()
  @IsIn(TICKETING_SECTOR_CLASSES as unknown as string[])
  sectorClass?: (typeof TICKETING_SECTOR_CLASSES)[number];

  @ApiPropertyOptional({ description: 'Mark the ticket as issued (true) or reopen it (false). Issued lines get no TTL reminder.' })
  @IsOptional()
  @IsBoolean()
  ticketed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

/** Flight numbers: letters, digits, spaces and hyphens only ("TG 319", "6E-1234"). */
const FLIGHT_NUMBER_RE = /^[A-Za-z0-9 -]+$/;
/** 24-hour "HH:mm". */
const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * PUT bookings/:bookingId/ticketing/:lineKey/sales-info
 *
 * Arrival / Departure details of one flight line, typed in by the SALES department. Every field is optional:
 * leave a field out to keep it, send null (or an empty flight number) to clear it.
 */
export class SaveSalesFlightInfoDto {
  @ApiPropertyOptional({ example: 'TG 319', description: 'Arrival flight number' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(FLIGHT_NUMBER_RE, { message: 'arrivalFlightNumber may only contain letters, digits, spaces and hyphens' })
  arrivalFlightNumber?: string | null;

  @ApiPropertyOptional({ example: '13:45', description: 'Arrival time, 24-hour HH:mm' })
  @IsOptional()
  @IsString()
  @Matches(TIME_HHMM_RE, { message: 'arrivalTime must be a 24-hour time like "13:45"' })
  arrivalTime?: string | null;

  @ApiPropertyOptional({ example: 'EK 353', description: 'Departure flight number' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(FLIGHT_NUMBER_RE, { message: 'departureFlightNumber may only contain letters, digits, spaces and hyphens' })
  departureFlightNumber?: string | null;

  @ApiPropertyOptional({ example: '21:30', description: 'Departure time, 24-hour HH:mm' })
  @IsOptional()
  @IsString()
  @Matches(TIME_HHMM_RE, { message: 'departureTime must be a 24-hour time like "21:30"' })
  departureTime?: string | null;
}

/** GET bookings/:bookingId/ticketing/emails/compose */
export class TicketingEmailComposeQueryDto {
  @ApiProperty({ description: 'Line keys ("day:index") to put in ONE email. All must belong to the same airline.', type: [String] })
  @Matches(/^\d+:\d+(,\d+:\d+)*$/, { message: 'lineKeys must look like "2:0,3:1"' })
  lineKeys: string;
}

/** POST bookings/:bookingId/ticketing/emails/send */
export class SendTicketingEmailDto {
  @ApiProperty({ type: [String], example: ['2:0'] })
  @IsArray()
  @ArrayMinSize(1)
  @Matches(/^\d+:\d+$/, { each: true })
  lineKeys: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsEmail({}, { each: true })
  to: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  cc?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  bcc?: string[];

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  subject: string;

  @ApiProperty({ description: 'Rich-text HTML from the compose dialog' })
  @IsString()
  @MinLength(1)
  bodyHtml: string;

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;
}

/** GET ticketing/summary?bookingIds=a,b,c — used by All Bookings and the dashboard. */
export class TicketingSummaryQueryDto {
  @ApiProperty({ description: 'Comma-separated booking ids (max 200).' })
  @IsString()
  bookingIds: string;
}