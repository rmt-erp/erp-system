import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingComment } from '../entities/booking-comment.entity';
import { CreateCommentDto } from '../dto/create-comment.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

@Injectable()
export class BookingCommentService {
  constructor(
    @InjectRepository(BookingComment)
    private readonly repo: Repository<BookingComment>,
  ) {}

  /** Full comment history for a booking, oldest first — a chat-style thread. */
  async history(bookingId: string): Promise<BookingComment[]> {
    return this.repo.find({ where: { bookingId }, order: { createdAt: 'ASC' } });
  }

  async create(bookingId: string, dto: CreateCommentDto, user?: RequestUser | null): Promise<BookingComment> {
    const authorName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || null : null;
    const comment = this.repo.create({
      bookingId,
      message: dto.message.trim(),
      authorId: user?.id ?? null,
      authorName,
      authorEmail: user?.email ?? null,
    });
    return this.repo.save(comment);
  }

  /**
   * Only the comment's own author may delete it (mirrors the append-only,
   * "own words only" nature of a discussion thread — nobody else's comment
   * silently disappears). Callers without bookings.edit never reach here at
   * all, per the controller's @RequirePermission guard.
   */
  async remove(bookingId: string, commentId: string, user?: RequestUser | null): Promise<{ success: true }> {
    const comment = await this.repo.findOne({ where: { id: commentId, bookingId } });
    if (!comment) throw new NotFoundException(`Comment ${commentId} not found on this booking`);
    if (comment.authorId && user?.id && comment.authorId !== user.id) {
      throw new ForbiddenException('You can only delete your own comments');
    }
    await this.repo.remove(comment);
    return { success: true };
  }
}