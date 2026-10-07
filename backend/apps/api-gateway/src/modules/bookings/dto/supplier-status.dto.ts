import { IsEnum, IsOptional, IsString, IsInt, IsDateString, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { SupplierType, SupplierBookingStatusValue } from '../entities/booking-supplier-status.entity';

export class CreateSupplierStatusDto {
  @ApiProperty({ enum: SupplierType })
  @IsEnum(SupplierType)
  supplierType: SupplierType;

  @ApiProperty()
  @IsString()
  supplierName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  dayNumber?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  date?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

/** One booked vehicle's assignment (Transport column group on the booking itinerary). */
export class VehicleAssignmentDto {
  @ApiProperty()
  @IsString()
  vehicleNumber: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  roadCaptainId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  roadCaptainName?: string | null;
}

export class UpdateSupplierStatusDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supplierName?: string;

  @ApiPropertyOptional({ enum: SupplierBookingStatusValue })
  @IsOptional()
  @IsEnum(SupplierBookingStatusValue)
  status?: SupplierBookingStatusValue;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  confirmationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  /** Flights — ticketing time limit date (YYYY-MM-DD); null clears it. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  ttlDate?: string | null;

  /** Transport — vehicle number + road captain per booked vehicle (whole array). */
  @ApiPropertyOptional({ type: [VehicleAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VehicleAssignmentDto)
  vehicleAssignments?: VehicleAssignmentDto[] | null;
}