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

  /** The vehicle type actually booked for this vehicle (International / Mountain "View more" panel). Optional. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicleTypeId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicleTypeName?: string | null;

  /** International / Mountain transport: the tour officer (inventory guide whose role / service is "Tour Officer") assigned to this vehicle. Optional. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tourOfficerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tourOfficerName?: string | null;

  /** International / Mountain transport: the pax flight time ("HH:mm") this vehicle was assigned for. Optional. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  flightTime?: string | null;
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

/**
 * PATCH bookings/:bookingId/itinerary-table/suppliers/:id — ONLY what the Itinerary table's editable cells change:
 * the line status (Stay / Transport / Guide statuses), the vehicle number + road captain of a transport line,
 * and the guide of a guide line. Nothing else on the line (notes, confirmation number, TTL …) can be sent here.
 */
export class UpdateItineraryTableLineDto {
  @ApiPropertyOptional({ enum: SupplierBookingStatusValue })
  @IsOptional()
  @IsEnum(SupplierBookingStatusValue)
  status?: SupplierBookingStatusValue;

  /** Guide lines only — the chosen guide's name. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supplierName?: string;

  /** Transport lines only — vehicle number + road captain per booked vehicle (whole array). */
  @ApiPropertyOptional({ type: [VehicleAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VehicleAssignmentDto)
  vehicleAssignments?: VehicleAssignmentDto[] | null;
}