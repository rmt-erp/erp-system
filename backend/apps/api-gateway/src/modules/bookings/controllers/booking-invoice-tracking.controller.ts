import { Body, Controller, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { BookingInvoiceTrackingService } from '../services/booking-invoice-tracking.service';
import { UpdateBookingInvoiceTrackingDto } from '../dto/update-booking-invoice-tracking.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingInvoiceTrackingController {
  constructor(private readonly service: BookingInvoiceTrackingService) {}

  // `bookings/:id/invoice-tracking` is a three-segment path, so it can never be
  // swallowed by BookingsController's `bookings/:id` routes.
  @Patch(':id/invoice-tracking')
  @ApiOperation({ summary: 'Set a booking\'s invoice status (sent / payment received) and its invoice / sent dates' })
  @RequirePermission('bookings.view')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingInvoiceTrackingDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.update(id, dto, user ?? undefined);
  }
}