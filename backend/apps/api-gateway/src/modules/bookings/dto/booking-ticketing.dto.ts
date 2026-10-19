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