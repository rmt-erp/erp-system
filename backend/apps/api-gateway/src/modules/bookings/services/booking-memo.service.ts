import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { hasAdminTierRole } from '@app/auth';
import { BookingMemo } from '../entities/booking-memo.entity';
import { CreateBookingMemoDto } from '../dto/create-booking-memo.dto';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Memos of ONE booking (the Memo tab). Whether the caller may see the booking at all is checked by the
 * controller (BookingsService#findOne) before any method here runs.
 */
@Injectable()
export class BookingMemoService {
  constructor(
    @InjectRepository(BookingMemo)
    private readonly repo: Repository<BookingMemo>,
  ) {}

  /** Newest first. */
  list(bookingId: string): Promise<BookingMemo[]> {
    return this.repo.find({ where: { bookingId }, order: { createdAt: 'DESC' } });
  }

  async create(bookingId: string, dto: CreateBookingMemoDto, user?: RequestUser | null): Promise<BookingMemo> {
    const authorName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || null : null;
    return this.repo.save(
      this.repo.create({
        bookingId,
        title: dto.title.trim(),
        text: dto.text.trim(),
        authorId: user?.id ?? null,
        authorName,
        authorEmail: user?.email ?? null,
      }),
    );
  }

  /** Only the person who wrote a memo, or an Admin / Super Admin, can remove it. */
  async remove(bookingId: string, memoId: string, user?: RequestUser | null): Promise<void> {
    const memo = await this.repo.findOne({ where: { id: memoId, bookingId } });
    if (!memo) throw new NotFoundException('Memo not found');
    const isAuthor = !!user?.id && memo.authorId === user.id;
    if (!isAuthor && !hasAdminTierRole(user?.roles)) {
      throw new ForbiddenException('Only the author of a memo or an admin can remove it');
    }
    await this.repo.delete({ id: memoId, bookingId });
  }
}
