import { IsBoolean, IsEnum, IsOptional, IsString, IsInt, IsDateString, IsArray, Matches, Min, ValidateIf, ValidateNested } from 'class-validator';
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

  /** The transport vendor picked from the Vehicle Number dropdown's "Vendors" list. Optional. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendorId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendorName?: string | null;

  /** The vendor's service / route picked in the "View more" panel. Optional. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  serviceId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  serviceName?: string | null;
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

const PICKUP_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * PATCH bookings/:bookingId/itinerary-table/suppliers/:id/pickup-time — the pick-up time of ONE transport line of
 * ONE booking (the transport service itself is never changed).
 */
export class UpdateTransportPickupTimeDto {
  @ApiProperty({ example: '08:30', nullable: true, description: 'Pick-up time, 24-hour HH:mm. null = reset to the service default.' })
  @ValidateIf((o) => o.pickupTime !== null)
  @Matches(PICKUP_TIME_RE, { message: 'pickupTime must be a 24-hour time like 08:30' })
  pickupTime: string | null;

  /** On a reset (pickupTime null): the service's own time the line goes back to (only used to word the notification). */
  @ApiPropertyOptional({ example: '08:00', nullable: true })
  @IsOptional()
  @Matches(PICKUP_TIME_RE, { message: 'defaultPickupTime must be a 24-hour time like 08:00' })
  defaultPickupTime?: string | null;

  /** The pick-up time the table showed before this change (only used to word the notification). */
  @ApiPropertyOptional({ example: '08:00', nullable: true })
  @IsOptional()
  @Matches(PICKUP_TIME_RE, { message: 'previousPickupTime must be a 24-hour time like 08:00' })
  previousPickupTime?: string | null;

  /** The transport service this line points at — the time is only applied while the line still points at it. */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  serviceId?: string | null;
}

/**
 * PATCH bookings/:bookingId/itinerary-table/stay-finalize — "Finalize Booking" on the Stay → View more window of ONE
 * Pre / Post night hotel line. The line is found by its day and its place among that day's hotel lines (the same way
 * the table pairs a hotel line with its supplier line).
 */
export class FinalizeStayNightDto {
  @ApiProperty({ example: 1, description: 'Day number of the Pre / Post night in the booking itinerary.' })
  @IsInt()
  @Min(1)
  dayNumber: number;

  @ApiProperty({ example: 0, description: 'Position of the hotel line among the hotel lines of that day (0 = first).' })
  @IsInt()
  @Min(0)
  hotelIndex: number;

  @ApiProperty({ description: 'true = finalize, false = take the finalization back.' })
  @IsBoolean()
  finalized: boolean;
}