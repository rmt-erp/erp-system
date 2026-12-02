import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { hasAdminTierRole } from '@app/auth';
import { BookingMemo } from '../entities/booking-memo.entity';
import { CreateBookingMemoDto, UpdateBookingMemoDto } from '../dto/create-booking-memo.dto';
import { sanitizeRichHtml } from '../utils/sanitize-rich-html.util';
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
    const text = sanitizeRichHtml(dto.text).trim();
    if (!text) throw new BadRequestException('The memo is empty');
    return this.repo.save(
      this.repo.create({
        bookingId,
        title: dto.title.trim(),
        text,
        authorId: user?.id ?? null,
        authorName,
        authorEmail: user?.email ?? null,
      }),
    );
  }

  /**
   * Edit a memo (its title and / or text) so the team can keep adding to the same note. Same rule as removing:
   * only the person who wrote it, or an Admin / Super Admin. The memo keeps its original date (`createdAt`);
   * `updatedAt` moves, which is how the page shows "Edited".
   */
  async update(bookingId: string, memoId: string, dto: UpdateBookingMemoDto, user?: RequestUser | null): Promise<BookingMemo> {
    const memo = await this.repo.findOne({ where: { id: memoId, bookingId } });
    if (!memo) throw new NotFoundException('Memo not found');
    const isAuthor = !!user?.id && memo.authorId === user.id;
    if (!isAuthor && !hasAdminTierRole(user?.roles)) {
      throw new ForbiddenException('Only the author of a memo or an admin can edit it');
    }
    if (dto.title === undefined && dto.text === undefined) throw new BadRequestException('Nothing to update');
    if (dto.title !== undefined) memo.title = dto.title.trim();
    if (dto.text !== undefined) memo.text = sanitizeRichHtml(dto.text).trim();
    if (!memo.title || !memo.text) throw new BadRequestException('A memo needs a title and some text');
    return this.repo.save(memo);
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
