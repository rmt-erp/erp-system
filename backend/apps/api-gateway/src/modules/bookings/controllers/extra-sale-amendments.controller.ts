import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { CreateExtraSaleDto } from '../dto/create-extra-sale.dto';
import { DecideExtraSaleAmendmentDto, RequestExtraSaleAmendmentDto } from '../dto/extra-sale-amendment.dto';
import { ExtraSaleAmendmentsService } from '../services/extra-sales-amendments.service';

/**
 * Extra Sales — amendments (request → Super Admin confirms → user edits → Super Admin verifies the edit → log).
 *
 * Mounted at its own `extra-sale-amendments` path (NOT under `extra-sales/`), so it can never clash with the
 * `extra-sales/:id/...` routes of ExtraSalesController, whatever order they are registered in.
 */
@ApiTags('Extra Sale Amendments')
@ApiBearerAuth()
@Controller('extra-sale-amendments')
export class ExtraSaleAmendmentsController {
  constructor(private readonly service: ExtraSaleAmendmentsService) {}

  @Post()
  @ApiOperation({ summary: 'Ask to amend an approved extra sale — sends a task + notification to the Super Admin(s)' })
  @RequirePermission('bookings.view')
  request(@Body() dto: RequestExtraSaleAmendmentDto, @CurrentUser() user: RequestUser | null) {
    return this.service.request(dto.extraSaleId, dto.reason, user);
  }

  @Get('by-sale/:extraSaleId')
  @ApiOperation({ summary: 'Every amendment of one extra sale, newest first' })
  @RequirePermission('bookings.view')
  bySale(@Param('extraSaleId', ParseUUIDPipe) extraSaleId: string) {
    return this.service.listForSale(extraSaleId);
  }

  @Get('by-booking/:bookingId')
  @ApiOperation({ summary: 'Every amendment of the extra sales linked to a booking (the QT booking, or an extra sale\'s own booking)' })
  @RequirePermission('bookings.view')
  byBooking(@Param('bookingId', ParseUUIDPipe) bookingId: string) {
    return this.service.listForBooking(bookingId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One amendment' })
  @RequirePermission('bookings.view')
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getOne(id);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve — the requester may now edit the extra sale (Super Admin only)' })
  @RequirePermission('bookings.view')
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideExtraSaleAmendmentDto | undefined, @CurrentUser() user: RequestUser | null) {
    return this.service.approve(id, dto?.note, user);
  }

  @Post(':id/decline')
  @ApiOperation({ summary: 'Decline — the extra sale stays as it is (Super Admin only)' })
  @RequirePermission('bookings.view')
  decline(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideExtraSaleAmendmentDto | undefined, @CurrentUser() user: RequestUser | null) {
    return this.service.decline(id, dto?.note, user);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Withdraw a request that has not been decided yet (the requester or the Super Admin)' })
  @RequirePermission('bookings.view')
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.cancel(id, user);
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Send the edited extra sale for verification (after the Super Admin confirmed the request). Nothing changes until it is approved' })
  @RequirePermission('bookings.view')
  submit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateExtraSaleDto, @CurrentUser() user: RequestUser | null) {
    return this.service.submit(id, dto, user);
  }

  @Post(':id/approve-changes')
  @ApiOperation({ summary: 'Approve the edited extra sale — applies it and stores the before → after log (Super Admin only)' })
  @RequirePermission('bookings.view')
  approveChanges(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideExtraSaleAmendmentDto | undefined, @CurrentUser() user: RequestUser | null) {
    return this.service.approveChanges(id, dto?.note, user);
  }

  @Post(':id/decline-changes')
  @ApiOperation({ summary: 'Decline the edited extra sale — it stays as it was (Super Admin only)' })
  @RequirePermission('bookings.view')
  declineChanges(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideExtraSaleAmendmentDto | undefined, @CurrentUser() user: RequestUser | null) {
    return this.service.declineChanges(id, dto?.note, user);
  }
}