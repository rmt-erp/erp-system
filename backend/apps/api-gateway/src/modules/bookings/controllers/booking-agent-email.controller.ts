import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { BookingAgentEmailService } from '../services/booking-agent-email.service';
import { SendBookingAgentEmailDto } from '../dto/send-booking-agent-email.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingAgentEmailController {
  constructor(private readonly service: BookingAgentEmailService) {}

  // Both paths have three segments, so BookingsController's `bookings/:id` routes can never swallow them.
  @Get(':id/agent-contact')
  @ApiOperation({ summary: "The booking's agent and the email address the agent email goes to" })
  @RequirePermission('bookings.view')
  contact(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.getContact(id, user ?? undefined);
  }

  @Get(':id/invoice-logo')
  @ApiOperation({ summary: "Logo of the company assigned to the booking's agent (invoice letterhead)" })
  @RequirePermission('bookings.view')
  invoiceLogo(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.getInvoiceLogo(id, user ?? undefined);
  }

  @Post(':id/send-agent-email')
  @ApiOperation({ summary: 'Email the itinerary (PDF) and price to the booking\'s agent' })
  // bookings.view (not bookings.edit): department users work from the dashboard and are not booking editors.
  // Change to 'bookings.edit' to restrict it to editors.
  @RequirePermission('bookings.view')
  @HttpCode(HttpStatus.OK)
  send(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendBookingAgentEmailDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.send(id, dto, user ?? undefined);
  }
}