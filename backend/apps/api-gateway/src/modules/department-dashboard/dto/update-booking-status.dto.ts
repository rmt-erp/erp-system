import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { BookingStatus } from '../../bookings/entities/booking.entity';

/**
 * Body for PATCH /department-dashboard/bookings/:bookingId/status — the
 * inline "Status" dropdown on the department dashboard table. Only the
 * status itself can be changed this way; everything else about the
 * booking still goes through the full booking edit screen.
 */
export class UpdateBookingStatusDto {
  @ApiProperty({ enum: BookingStatus })
  @IsEnum(BookingStatus)
  status: BookingStatus;
}