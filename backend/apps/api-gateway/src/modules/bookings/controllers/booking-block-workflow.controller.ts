import { Body, Controller, Get, ParseUUIDPipe, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingBlockWorkflowService } from '../services/booking-block-workflow.service';
import { AssignBlockTasksDto, BlockHandoverDto, CancelBlockDepartureDto, QtGenerateDto } from '../dto/block-workflow.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * The steps that follow creating a block booking: assign tasks → confirm / cancel the departure → QT Generate.
 * All routes are two-plus segments ('bookings/:bookingId/block/...'), so — like BookingFulfillmentController —
 * they cannot collide with 'bookings/:id' and their position in the module does not matter.
 */
@ApiTags('Block Booking Workflow')
@ApiBearerAuth()
@Controller('bookings/:bookingId/block')
export class BookingBlockWorkflowController {
  constructor(private readonly workflow: BookingBlockWorkflowService) {}

  @Get('workflow')
  @ApiOperation({ summary: 'Where a block booking is in the workflow, and what the user can do next' })
  @RequirePermission('bookings.view')
  state(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    return this.workflow.getState(bookingId, user ?? undefined);
  }

  @Post('assign-tasks')
  @ApiOperation({ summary: 'Send the block booking to Reservation, Ticketing (tasks) and Transport, Permit (information only)' })
  @RequirePermission('bookings.edit')
  assignTasks(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: AssignBlockTasksDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.workflow.assignTasks(bookingId, dto, user ?? undefined);
  }

  @Post('confirm-departure')
  @ApiOperation({ summary: 'Confirm the departure date — next step is QT Generate' })
  @RequirePermission('bookings.edit')
  confirmDeparture(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    return this.workflow.confirmDeparture(bookingId, user ?? undefined);
  }

  @Post('cancel-departure')
  @ApiOperation({ summary: 'Cancel the departure date — the departments are told to cancel their bookings' })
  @RequirePermission('bookings.edit')
  cancelDeparture(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CancelBlockDepartureDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.workflow.cancelDeparture(bookingId, dto, user ?? undefined);
  }

  @Post('qt-generate')
  @ApiOperation({ summary: 'QT Generate — save pax + room types, generate the QT ref number, lock the booking, send each department its task + e-mail' })
  @RequirePermission('bookings.edit')
  qtGenerate(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: QtGenerateDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.workflow.qtGenerate(bookingId, dto, user ?? undefined);
  }

  @Post('handover')
  @ApiOperation({ summary: 'Send the final tasks again when the QT was generated but the departments could not be told' })
  @RequirePermission('bookings.edit')
  handover(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: BlockHandoverDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.workflow.handover(bookingId, dto, user ?? undefined);
  }
}