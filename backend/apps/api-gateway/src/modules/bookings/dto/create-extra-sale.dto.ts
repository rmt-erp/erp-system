import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST extra-sales — what the Create Extra Sale form sends. The EX number, totals and status are NOT part of it: the server works them out. */
export class CreateExtraSaleDto {
  @ApiProperty({ example: 2027, description: 'Year of the sale — its last 3 digits start the EX number (027EX0001)' })
  @IsInt()
  @Min(2000)
  @Max(2100)
  year: number;

  @ApiPropertyOptional({ description: 'Booking picked by QT number (leave out when the sale is not tied to a booking)' })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @ApiProperty({ description: 'Brand (company) from Settings → Company / Brands' })
  @IsUUID()
  brandId: string;

  @ApiProperty({ example: '2027-03-15' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'serviceDate must be yyyy-MM-dd' })
  serviceDate: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  paxGroupName: string;

  @ApiPropertyOptional({ description: 'Ignored when the booking has its own file number' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  fileNumber?: string;

  @ApiPropertyOptional({ description: 'RMT / FIT when there is no booking (or the booking has no agent)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  agentName?: string;

  @ApiPropertyOptional({ description: '"None" or any tour leader name. Pre-filled from the booking when one is chosen, but always editable' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  tourLeader?: string;

  @ApiPropertyOptional({ description: 'Optional; ignored when a booking is chosen' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  paxCount?: number;

  @ApiProperty({ type: 'array', description: 'Services picked with the itinerary "Add item" modal' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @Type(() => Object)
  serviceItems: Record<string, unknown>[];

  @ApiPropertyOptional({ type: 'array', description: 'The itinerary day(s) built with the \"Add item\" modal (full selections with pricing)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @IsObject({ each: true })
  @Type(() => Object)
  serviceDays?: Record<string, unknown>[];

  @ApiProperty({ enum: ['per_person', 'total'] })
  @IsIn(['per_person', 'total'])
  priceBasis: 'per_person' | 'total';

  @ApiProperty({ enum: ['USD', 'NPR'] })
  @IsIn(['USD', 'NPR'])
  currency: 'USD' | 'NPR';

  @ApiProperty({ description: 'Per person or for the whole group, depending on priceBasis' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  price: number;

  @ApiPropertyOptional({ description: 'Free-text review note' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  review?: string;

  @ApiPropertyOptional({ description: 'Booking chosen: ids of the booking pax who get this service' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  selectedPaxIds?: string[];

  @ApiPropertyOptional({ description: 'No booking: the pax detail forms' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsObject({ each: true })
  @Type(() => Object)
  paxList?: Record<string, unknown>[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  paymentCollectionBy?: string;

  @ApiPropertyOptional({ description: 'The person the allowance is payable to (a name)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  allowancePayable?: string;

  @ApiPropertyOptional({ example: '2027-03-15' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'allowancePaidDate must be yyyy-MM-dd' })
  @IsISO8601({ strict: true })
  allowancePaidDate?: string;

  @ApiPropertyOptional({ description: "In the sale's currency" })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000_000)
  commissionPayable?: number;

  @ApiPropertyOptional({ example: '2027-03-15' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'commissionPayableDate must be yyyy-MM-dd' })
  @IsISO8601({ strict: true })
  commissionPayableDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  commissionTourLeader?: string;
}