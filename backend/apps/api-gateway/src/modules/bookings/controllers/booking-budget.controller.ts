import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { BookingBudgetService } from '../services/booking-budget.service';
import { SetReceiptNumberDto, UpdateBookingBudgetDto } from '../dto/update-booking-budget.dto';
import { BookingBudgetEditRequestService } from '../services/booking-budget-edit-request.service';
import { ApplyBudgetEditDto, ApproveBudgetReviewDto, CreateBudgetEditRequestDto, DecideBudgetEditRequestDto } from '../dto/budget-edit-request.dto';
import { BookingBudgetCommentService } from '../services/booking-budget-comment.service';
import { AddBudgetCommentDto, SetBudgetCommentResolvedDto } from '../dto/budget-comment.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingBudgetController {
  constructor(
    private readonly service: BookingBudgetService,
    private readonly editRequests: BookingBudgetEditRequestService,
    private readonly comments: BookingBudgetCommentService,
  ) {}

  @Get(':id/budget-comments/:kind')
  @ApiOperation({ summary: 'Comment threads of the Preliminary or Final budget' })
  @RequirePermission('bookings.view')
  listComments(@Param('id', ParseUUIDPipe) id: string, @Param('kind') kind: string, @CurrentUser() user: RequestUser | null) {
    return this.comments.list(id, kind, user ?? undefined);
  }

  @Post(':id/budget-comments/:kind')
  @ApiOperation({ summary: 'Comment on a row or section of a budget' })
  @RequirePermission('bookings.view')
  addComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Body() dto: AddBudgetCommentDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.comments.add(id, kind, dto, user ?? undefined);
  }

  @Patch(':id/budget-comments/:kind/:threadId')
  @ApiOperation({ summary: 'Resolve or reopen a budget comment thread' })
  @RequirePermission('bookings.view')
  resolveComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: SetBudgetCommentResolvedDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.comments.setResolved(id, kind, threadId, dto.resolved, user ?? undefined);
  }

  @Delete(':id/budget-comments/:kind/:threadId/:messageId')
  @ApiOperation({ summary: 'Delete a budget comment (its author or Super Admin / Admin)' })
  @RequirePermission('bookings.view')
  deleteComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.comments.remove(id, kind, threadId, messageId, user ?? undefined);
  }

  @Post(':id/budget-review')
  @ApiOperation({ summary: 'Send the preliminary budget to Super Admin / Admin for review' })
  @RequirePermission('bookings.view')
  requestReview(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.editRequests.requestReview(id, user ?? undefined);
  }

  @Put(':id/budget-review/approve')
  @ApiOperation({ summary: 'Approve and lock the preliminary budget (Super Admin / Admin only)' })
  @RequirePermission('bookings.view')
  approveReview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveBudgetReviewDto, @CurrentUser() user: RequestUser | null) {
    return this.editRequests.approveReview(id, dto.payload, user ?? undefined);
  }

  @Put(':id/budget-review/reject')
  @ApiOperation({ summary: 'Reject the preliminary budget sent for review (Super Admin / Admin only)' })
  @RequirePermission('bookings.view')
  rejectReview(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.editRequests.rejectReview(id, user ?? undefined);
  }

  @Post(':id/budget-edit-requests')
  @ApiOperation({ summary: 'Ask Super Admin / Admin to unlock columns of a budget row' })
  @RequirePermission('bookings.view')
  createEditRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBudgetEditRequestDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.editRequests.create(id, dto, user ?? undefined);
  }

  @Put(':id/budget-edit-requests/:requestId/decision')
  @ApiOperation({ summary: 'Approve or reject an unlock request (Super Admin / Admin only)' })
  @RequirePermission('bookings.view')
  decideEditRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: DecideBudgetEditRequestDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.editRequests.decide(id, requestId, dto.approve, user ?? undefined);
  }

  @Put(':id/budget-edit-requests/:requestId/apply')
  @ApiOperation({ summary: 'Save one approved value; that column locks again' })
  @RequirePermission('bookings.view')
  applyEdit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ApplyBudgetEditDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.editRequests.apply(id, requestId, dto, user ?? undefined);
  }

  // `bookings/:id/budget` is a three-segment path, so it can never be swallowed by BookingsController's
  // `bookings/:id` routes (same reasoning as `:id/invoice-tracking`).
  @Get(':id/budget')
  @ApiOperation({ summary: 'The saved Preliminary and Final budgets of a booking' })
  @RequirePermission('bookings.view')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.get(id, user ?? undefined);
  }

  @Put(':id/budget/:kind')
  @ApiOperation({ summary: 'Save (or clear with null) the Preliminary or Final budget of a booking' })
  @RequirePermission('bookings.view')
  async save(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Body() dto: UpdateBookingBudgetDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    // Super Admin / Admin, Sales Admin and the Sales department may add / edit / remove a budget; everyone else can only
    // read it (view-only on the budget page).
    await this.service.assertMayEdit(user);
    return this.service.save(id, kind, dto.budget, user ?? undefined);
  }

  // Both routes apply only to bookings whose agent pays before arrival (see budget-receipt-lock.util).
  @Put(':id/receipt-number')
  @ApiOperation({ summary: 'Enter or change the receipt number, which unlocks the budget (Super Admin / Admin only)' })
  @RequirePermission('bookings.view')
  setReceiptNumber(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetReceiptNumberDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.setReceiptNumber(id, dto.receiptNo, user ?? undefined);
  }

  @Post(':id/receipt-number/request')
  @ApiOperation({ summary: 'Ask every Super Admin / Admin to enter the receipt number of a locked budget' })
  @RequirePermission('bookings.view')
  requestReceiptNumber(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.requestReceiptNumber(id, user ?? undefined);
  }
}