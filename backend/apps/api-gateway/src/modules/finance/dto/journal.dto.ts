import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  JOURNAL_SOURCES,
  JOURNAL_STATUSES,
  type JournalSource,
  type JournalStatus,
} from '../constants/finance.constants';
import { toBool } from './account.dto';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MSG = 'must be a date in YYYY-MM-DD format';

export class JournalLineDto {
  @ApiProperty()
  @IsUUID()
  accountId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ description: 'Debit amount (entry currency). Exactly one of debit / credit must be > 0.' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  debit?: number;

  @ApiPropertyOptional({ description: 'Credit amount (entry currency). Exactly one of debit / credit must be > 0.' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  credit?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  bookingId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  costCentreId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  vendorId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  partyName?: string | null;
}

export class CreateJournalEntryDto {
  @ApiProperty({ example: '2026-10-25' })
  @Matches(DATE_REGEX, { message: `entryDate ${DATE_MSG}` })
  entryDate: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiPropertyOptional({ description: 'Defaults to the base currency', example: 'USD' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  currency?: string;

  @ApiPropertyOptional({ description: 'Base-currency units per 1 unit of `currency`. Looked up from Settings → Currency when omitted.' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0.000001)
  exchangeRate?: number;

  @ApiPropertyOptional({ description: 'Link the whole entry to a booking', nullable: true })
  @IsOptional()
  @IsUUID()
  bookingId?: string | null;

  @ApiProperty({ type: [JournalLineDto] })
  @IsArray()
  @ArrayMinSize(2, { message: 'A journal entry needs at least two lines' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines: JournalLineDto[];

}

/** Draft edit — every field optional; `lines`, when sent, replaces all lines. */
export class UpdateJournalEntryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DATE_REGEX, { message: `entryDate ${DATE_MSG}` })
  entryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5)
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0.000001)
  exchangeRate?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  bookingId?: string | null;

  @ApiPropertyOptional({ type: [JournalLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2, { message: 'A journal entry needs at least two lines' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines?: JournalLineDto[];
}

export class ReverseJournalEntryDto {
  @ApiPropertyOptional({ description: 'Why this entry is being reversed' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional({ description: 'Date of the reversal (defaults to today)', example: '2026-10-25' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `reversalDate ${DATE_MSG}` })
  reversalDate?: string;
}

export class JournalQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ enum: JOURNAL_STATUSES })
  @IsOptional()
  @IsIn(JOURNAL_STATUSES as unknown as string[])
  status?: JournalStatus;

  @ApiPropertyOptional({ enum: JOURNAL_SOURCES })
  @IsOptional()
  @IsIn(JOURNAL_SOURCES as unknown as string[])
  source?: JournalSource;

  @ApiPropertyOptional({ description: 'Entry number, description or reference' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: '2026-07-16' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `from ${DATE_MSG}` })
  from?: string;

  @ApiPropertyOptional({ example: '2027-07-15' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `to ${DATE_MSG}` })
  to?: string;

  @ApiPropertyOptional({ description: 'Only entries touching this account' })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({ description: 'Only entries linked to this booking' })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @ApiPropertyOptional({ description: 'Only entries in this fiscal year' })
  @IsOptional()
  @IsUUID()
  fiscalYearId?: string;
}

export class LedgerQueryDto {
  @ApiPropertyOptional({ example: '2026-07-16' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `from ${DATE_MSG}` })
  from?: string;

  @ApiPropertyOptional({ example: '2027-07-15' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `to ${DATE_MSG}` })
  to?: string;

  @ApiPropertyOptional({ description: 'Filter lines to one booking' })
  @IsOptional()
  @IsUUID()
  bookingId?: string;
}

export class TrialBalanceQueryDto {
  @ApiPropertyOptional({ description: 'Balances as of this date (default today)', example: '2026-10-25' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `asOf ${DATE_MSG}` })
  asOf?: string;

  @ApiPropertyOptional({ description: 'Start of the range; omit for "since inception"', example: '2026-07-16' })
  @IsOptional()
  @Matches(DATE_REGEX, { message: `from ${DATE_MSG}` })
  from?: string;

  @ApiPropertyOptional({ description: 'Hide accounts with a zero balance (default false — every account is listed)' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  hideZero?: boolean;
}