import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength } from 'class-validator';

/** Body of PATCH /bookings/:id/booking-number (Super Admin only). */
export class UpdateBookingNumberDto {
  @ApiProperty({ example: '026QT0123', description: 'The new booking number (QT). Must not be used by any other booking, trashed ones included.' })
  // Trim + upper-case first so "026qt0123 " is stored as "026QT0123".
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Z0-9][A-Z0-9_-]{2,39}$/, {
    message: 'Booking number may only contain letters, numbers, "-" and "_" (3–40 characters), e.g. 026QT0123.',
  })
  bookingNumber: string;
}