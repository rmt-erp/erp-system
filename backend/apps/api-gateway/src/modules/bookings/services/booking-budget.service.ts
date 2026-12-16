import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, hasAdminTierRole, hasSalesAdminRole } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { BookingsService } from './bookings.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { BUDGET_KINDS, BudgetKindValue } from '../dto/update-booking-budget.dto';

/** Same loose match as `isSalesDepartment` in the front end (hooks/use-is-sales.ts) — keep the two in step. */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/** Biggest budget JSON accepted per kind (a trip with hundreds of rows is still far below this). */
const MAX_BUDGET_BYTES = 1_000_000;

/**
 * The Preliminary / Final budget of a booking ("Generate budget" on the booking page).
 *
 * Deliberately separate from BookingsService#update, like invoice tracking: budgets are prepared by the
 * accounts / operations people around and after the trip — when the booking is confirmed and locked, and
 * not by the booking's creator — so the edit-lock and creator rules must not apply here. Visibility is
 * still enforced through BookingsService#findOne.
 */
@Injectable()
export class BookingBudgetService {
  constructor(
    @InjectRepository(Booking) private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly bookingsService: BookingsService,
  ) {}

  /**
   * Who may add / edit / remove a budget: the admin tier (Super Admin / Admin), Sales Admin and the Sales department.
   * Everyone else who can open the booking can only read it (view-only on the budget page).
   */
  async assertMayEdit(user?: { id?: string; roles?: string[] } | null): Promise<void> {
    if (hasAdminTierRole(user?.roles) || hasSalesAdminRole(user?.roles)) return;
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    if (isSalesDepartment(dbUser?.department ?? null)) return;
    throw new ForbiddenException('Only the Sales department or an admin can edit a budget');
  }

  private assertKind(kind: string): asserts kind is BudgetKindValue {
    if (!(BUDGET_KINDS as readonly string[]).includes(kind)) {
      throw new BadRequestException(`kind must be one of: ${BUDGET_KINDS.join(', ')}`);
    }
  }

  async get(id: string, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(id, currentUser);
    const data = (booking.budgetData ?? {}) as Record<string, any>;
    return { preliminary: data.preliminary ?? null, final: data.final ?? null };
  }

  async save(id: string, kind: string, budget: Record<string, any> | null | undefined, currentUser?: RequestUser) {
    this.assertKind(kind);
    if (budget && Buffer.byteLength(JSON.stringify(budget), 'utf8') > MAX_BUDGET_BYTES) {
      throw new BadRequestException('Budget is too large to save');
    }
    const booking = await this.bookingsService.findOne(id, currentUser);
    const next: Record<string, any> = { ...((booking.budgetData ?? {}) as Record<string, any>) };
    if (budget) {
      next[kind] = {
        ...budget,
        savedAt: new Date().toISOString(),
        savedBy: currentUser ? ((currentUser as any).name ?? (currentUser as any).email ?? (currentUser as any).id ?? null) : null,
      };
    } else {
      delete next[kind];
    }
    booking.budgetData = Object.keys(next).length ? next : null;
    await this.bookingRepository.save(booking);
    return { [kind]: next[kind] ?? null };
  }
}