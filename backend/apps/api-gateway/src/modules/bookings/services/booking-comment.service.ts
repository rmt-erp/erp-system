import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BookingComment } from '../entities/booking-comment.entity';
import { Booking } from '../entities/booking.entity';
import { CreateCommentDto } from '../dto/create-comment.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { User } from '@app/auth';
import { NotificationService } from '@app/notification';
import { buildFrontendUrl, buildMentionHandles, extractMentionHandles } from '@app/common';
import { bookingCommentHtml, bookingCommentText, BookingCommentEmailParams } from '../booking-comment.templates';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class BookingCommentService {
  private readonly logger = new Logger(BookingCommentService.name);

  constructor(
    @InjectRepository(BookingComment)
    private readonly repo: Repository<BookingComment>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly notificationService: NotificationService,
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
    const saved = await this.repo.save(comment);
    // Fire-and-forget — the comment is already saved by the time this runs,
    // notification delivery is best-effort and must never block or fail
    // the request that just succeeded (same pattern as
    // ItineraryCommentService#notifyThreadEvent).
    void this.notifyComment(bookingId, saved, user ?? undefined);
    return saved;
  }

  /**
   * Notifies everyone with a stake in this booking — whoever created it,
   * the assigned agent, and every distinct person who has commented on it
   * before — whenever a new comment is posted. In-app (bell icon) and
   * email, both best-effort per recipient.
   */
  private async notifyComment(bookingId: string, comment: BookingComment, currentUser?: RequestUser): Promise<void> {
    try {
      await this.doNotifyComment(bookingId, comment, currentUser);
    } catch (err) {
      this.logger.warn(`notifyComment failed for booking ${bookingId}: ${(err as Error)?.message}`);
    }
  }

  private async doNotifyComment(bookingId: string, comment: BookingComment, currentUser?: RequestUser): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) return;

    const actorId = currentUser?.id ?? null;
    const actorName = comment.authorName ?? 'Someone';

    const recipientIds = new Set<string>();
    if (booking.createdBy && UUID_RE.test(booking.createdBy)) recipientIds.add(booking.createdBy);
    if (booking.agentId && UUID_RE.test(booking.agentId)) recipientIds.add(booking.agentId);

    const priorComments = await this.repo.find({ where: { bookingId }, select: ['authorId'] });
    for (const c of priorComments) {
      if (c.authorId && UUID_RE.test(c.authorId)) recipientIds.add(c.authorId);
    }

    // @mentions in the comment text — resolved the same way as
    // ItineraryCommentService#doNotifyThreadEvent, against every active
    // user's derived handle(s) (see buildMentionHandles), so tagging
    // "@jane.doe" notifies Jane even if she's never touched this booking
    // before.
    const mentionedIds = new Set<string>();
    const handles = extractMentionHandles(comment.message);
    if (handles.length > 0) {
      const allUsers = await this.userRepo.find({ where: { isActive: true } });
      for (const candidate of allUsers) {
        if (candidate.id === actorId) continue;
        const candidateHandles = buildMentionHandles(candidate);
        if (handles.some((h) => candidateHandles.includes(h))) {
          mentionedIds.add(candidate.id);
          recipientIds.add(candidate.id);
        }
      }
    }
    if (actorId) recipientIds.delete(actorId);
    if (recipientIds.size === 0) return;

    const bookingLabel = booking.customerName
      ? `${booking.bookingNumber} — ${booking.customerName}`
      : booking.bookingNumber;
    const bookingUrl = buildFrontendUrl(`/bookings/${bookingId}`);
    const recipients = await this.userRepo.find({ where: { id: In([...recipientIds]) } });

    await Promise.all([...recipientIds].map(async (userId) => {
      // Being tagged is the more relevant reason a mentioned recipient is
      // hearing about this, even if they'd also qualify as a stakeholder
      // (creator/agent/prior commenter) — surface the mention flavor.
      const isMention = mentionedIds.has(userId);
      const notifType = isMention ? 'booking_comment_mentioned' : 'booking_comment_commented';
      const verb = isMention ? 'mentioned you in a comment on' : 'commented on';

      try {
        await this.notificationService.notifyUser({
          userId,
          type: notifType,
          title: `${actorName} ${verb} ${bookingLabel}`,
          message: comment.message,
          link: `/bookings/${bookingId}`,
        });
      } catch { /* in-app feed is best-effort */ }

      const recipient = recipients.find((u) => u.id === userId);
      if (!recipient?.email) return;
      try {
        const params: BookingCommentEmailParams = {
          recipientName: recipient.fullName || recipient.firstName || 'there',
          actorName,
          bookingLabel,
          commentText: comment.message,
          bookingUrl,
          isMention,
        };
        await this.notificationService.sendEmail(
          recipient.email,
          `${actorName} ${verb} ${bookingLabel}`,
          bookingCommentHtml(params),
          bookingCommentText(params),
        );
      } catch { /* best-effort */ }
    }));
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