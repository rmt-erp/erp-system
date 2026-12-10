import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { Itinerary } from '../../itinerary/entities/itinerary.entity';
import { SetTourLeaderDto } from '../dto/tour-leader.dto';

/** Same loose match as `isSalesDepartment` in the front end (hooks/use-is-sales.ts) — keep the two in step. */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

export interface BookingTourLeaders {
  /** How many tour leaders the booking's itinerary(ies) include. 0 = no tour leader (the table shows no tour leader fields). */
  count: number;
  /** day number (as text) → one name per tour leader slot ('' = nobody typed yet). */
  assignments: Record<string, string[]>;
}

/**
 * Tour leaders of a booking, typed into the Guide column of the Itinerary table.
 *
 * The number of tour leaders comes from the booking's itinerary(ies) — "Tour leader" + its count, summed when the booking
 * combines several, at least 1 when the leader switch is on (the same rule the vendor emails use). The names are free text
 * saved per day and per tour leader on the booking (`tourLeaderAssignments`); nothing else about the booking, its guide
 * lines or its supplier statuses is touched.
 */
@Injectable()
export class BookingTourLeaderService {
  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Itinerary) private readonly itineraryRepo: Repository<Itinerary>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  /** Like the Guide column itself: the Sales department and the admin tier only. */
  async assertMayEdit(user?: { id?: string; roles?: string[] } | null): Promise<void> {
    if (hasAdminTierRole(user?.roles)) return;
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    if (isSalesDepartment(dbUser?.department ?? null)) return;
    throw new ForbiddenException('Only the Sales department can change the tour leader of this booking');
  }

  private async countFor(booking: Booking): Promise<number> {
    const ids = [...new Set([...(booking.itineraryIds ?? []), ...(booking.itineraryId ? [booking.itineraryId] : [])])];
    if (ids.length === 0) return 0;
    const itineraries = await this.itineraryRepo
      .find({ where: { id: In(ids) }, select: ['id', 'hasTourLeader', 'tourLeaderCount'] })
      .catch(() => [] as Itinerary[]);
    const withLeader = itineraries.filter((i) => i.hasTourLeader);
    if (withLeader.length === 0) return 0;
    return Math.max(1, withLeader.reduce((sum, i) => sum + (Number(i.tourLeaderCount) || 0), 0));
  }

  async get(booking: Booking): Promise<BookingTourLeaders> {
    const count = await this.countFor(booking);
    if (count === 0) return { count: 0, assignments: {} };
    const raw = (booking.tourLeaderAssignments ?? {}) as Record<string, unknown>;
    const assignments: Record<string, string[]> = {};
    for (const [day, names] of Object.entries(raw)) {
      if (!Array.isArray(names)) continue;
      assignments[day] = Array.from({ length: count }, (_, i) => String(names[i] ?? ''));
    }
    return { count, assignments };
  }

  /** Saves (or clears, with an empty name) one tour leader slot of one day. Returns the booking's tour leaders. */
  async set(booking: Booking, dto: SetTourLeaderDto): Promise<BookingTourLeaders> {
    const count = await this.countFor(booking);
    if (count === 0) throw new BadRequestException('This booking has no tour leader');
    if (dto.slot >= count) throw new BadRequestException(`This booking has ${count} tour leader${count === 1 ? '' : 's'}`);
    const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
    if (!days.some((d, i) => (Number(d?.dayNumber) || i + 1) === dto.dayNumber)) {
      throw new BadRequestException('This booking has no such itinerary day');
    }
    const name = dto.name.replace(/\s+/g, ' ').trim();

    // Read-modify-write under a row lock, so two people saving different days at once never overwrite each other.
    await this.bookingRepo.manager.transaction(async (em) => {
      const row = await em.getRepository(Booking).findOne({
        where: { id: booking.id },
        select: ['id', 'tourLeaderAssignments'],
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new NotFoundException('Booking not found');
      const all: Record<string, string[]> = { ...((row.tourLeaderAssignments ?? {}) as Record<string, string[]>) };
      const key = String(dto.dayNumber);
      const slots = Array.from({ length: count }, (_, i) => String(all[key]?.[i] ?? ''));
      slots[dto.slot] = name;
      if (slots.every((s) => !s)) delete all[key];
      else all[key] = slots;
      await em.getRepository(Booking).update({ id: booking.id }, { tourLeaderAssignments: all } as any);
      booking.tourLeaderAssignments = all;
    });
    return this.get(booking);
  }
}