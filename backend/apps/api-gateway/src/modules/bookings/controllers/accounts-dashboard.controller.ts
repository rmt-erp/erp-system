import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, User, hasAdminTierRole } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { BookingsService } from '../services/bookings.service';
import { BookingBudgetService } from '../services/booking-budget.service';
import { BookingBudgetCommentService } from '../services/booking-budget-comment.service';
import { AddBudgetCommentDto, SetBudgetCommentResolvedDto } from '../dto/budget-comment.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Accounts dashboard: every generated budget, its preview and its comments.
 * No @RequirePermission on purpose: access is Super Admin / Admin / Accounts department, checked on EVERY route.
 */
@ApiTags('Accounts dashboard')
@ApiBearerAuth()
@Controller('accounts-dashboard')
export class AccountsDashboardController {
  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly bookings: BookingsService,
    private readonly budgets: BookingBudgetService,
    private readonly comments: BookingBudgetCommentService,
  ) {}

  private async assertAccess(user: RequestUser | null): Promise<RequestUser> {
    if (user && hasAdminTierRole(user.roles)) return user;
    const row = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    const isAccounts = [row?.department?.code, row?.department?.name].some((v) =>
      (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').includes('account'),
    );
    if (!user || !isAccounts) throw new ForbiddenException('Only the Accounts department or an admin can open this');
    return user;
  }

  @Get()
  async list(@CurrentUser() user: RequestUser | null) {
    await this.assertAccess(user);
    const found = await this.bookingRepo
      .createQueryBuilder('b')
      .select(['b.id', 'b.bookingNumber', 'b.bookingFileName', 'b.agentName', 'b.budgetData'])
      .where('b.budgetData IS NOT NULL')
      .getMany();

    const rows = found.flatMap((b) => {
      const data = (b.budgetData ?? {}) as Record<string, any>;
      const review = data.prelimReview;
      // Same rule as the Guide Planning sheet's Budget Status: the review decides, otherwise "prepared".
      const status =
        review?.status === 'approved' ? 'approved'
        : review?.status === 'pending' ? 'approval_request'
        : review?.status === 'rejected' ? 'denied'
        : 'prepared';
      return (['preliminary', 'final'] as const)
        .filter((kind) => data[kind])
        .map((kind) => ({
          bookingId: b.id,
          kind,
          bookingNumber: b.bookingNumber || null,
          bookingFileName: b.bookingFileName || null,
          agencyName: b.agentName || null,
          createdAt: data[kind].createdAt ?? null,
          savedAt: data[kind].savedAt ?? null,
          createdBy: data[kind].createdByName || data[kind].header?.preparedBy || null,
          // Only the preliminary budget has an approval step; the final one opens because of it.
          approvedBy: status === 'approved' ? review.approvedByName ?? null : null,
          approvedAt: status === 'approved' ? review.approvedAt ?? null : null,
          status,
        }));
    });
    const time = (r: { createdAt: string | null; savedAt: string | null }) => String(r.createdAt ?? r.savedAt ?? '');
    return rows.sort((a, b) => time(b).localeCompare(time(a)));
  }

  @Get(':id/budget')
  async budget(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    const me = await this.assertAccess(user);
    await this.bookings.findOne(id, me);
    return this.budgets.get(id, me);
  }

  @Get(':id/comments/:kind')
  async listComments(@Param('id', ParseUUIDPipe) id: string, @Param('kind') kind: string, @CurrentUser() user: RequestUser | null) {
    return this.comments.list(id, kind, await this.assertAccess(user));
  }

  @Post(':id/comments/:kind')
  async addComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Body() dto: AddBudgetCommentDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.comments.add(id, kind, dto, await this.assertAccess(user));
  }

  @Patch(':id/comments/:kind/:threadId')
  async resolveComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Body() dto: SetBudgetCommentResolvedDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.comments.setResolved(id, kind, threadId, dto.resolved, await this.assertAccess(user));
  }

  @Delete(':id/comments/:kind/:threadId/:messageId')
  async deleteComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Param('threadId', ParseUUIDPipe) threadId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.comments.remove(id, kind, threadId, messageId, await this.assertAccess(user));
  }
}
