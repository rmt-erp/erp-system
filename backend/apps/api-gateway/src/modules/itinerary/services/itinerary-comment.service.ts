import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  ItineraryComment, ItineraryCommentMessage, ItineraryCommentItemType,
} from '../entities/itinerary-comment.entity';
import { Itinerary } from '../entities/itinerary.entity';
import {
  CreateItineraryCommentDto, ItineraryCommentTargetDto,
  ResolveItineraryCommentDto, ReopenItineraryCommentDto,
} from '../dto/itinerary-comment.dto';
import { RequestUser } from './itinerary.service';
import { User, Role, UserRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { buildFrontendUrl, buildMentionHandles, extractMentionHandles } from '@app/common';
import { commentThreadHtml, commentThreadText, CommentThreadEmailParams } from '../itinerary-verification.templates';

@Injectable()
export class ItineraryCommentService {
  private readonly logger = new Logger(ItineraryCommentService.name);

  constructor(
    @InjectRepository(ItineraryComment)
    private readonly repo: Repository<ItineraryComment>,
    @InjectRepository(Itinerary)
    private readonly itineraryRepo: Repository<Itinerary>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepo: Repository<UserRole>,
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Every active Super Admin — always a stakeholder in comment activity,
   * even when they've never posted in the thread. Same join pattern as
   * ItineraryService#findSuperAdmins (users -> user_roles -> roles), kept
   * separate here since it's a different repo set/module boundary.
   */
  private async findSuperAdmins(): Promise<User[]> {
    const superAdminRole = await this.roleRepo.findOne({ where: { name: 'super_admin' } });
    if (!superAdminRole) return [];
    const userRoles = await this.userRoleRepo.find({ where: { roleId: superAdminRole.id } });
    const userIds = [...new Set(userRoles.map((ur) => ur.userId))];
    if (userIds.length === 0) return [];
    return this.userRepo.find({ where: { id: In(userIds), isActive: true } });
  }

  private displayName(currentUser?: RequestUser | null): string | null {
    if (!currentUser) return null;
    const name = [currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ').trim();
    return name || currentUser.email || null;
  }

  /** Human-readable label for the notification/email — e.g. "Day 3" or "Hotel — Hyatt Regency". */
  private targetLabel(thread: Pick<ItineraryComment, 'targetType' | 'dayNumber' | 'itemType' | 'itemLabel'>): string {
    if (thread.targetType === 'day') {
      return `Day ${thread.dayNumber}`;
    }
    const itemTypeLabel = thread.itemType
      ? thread.itemType.charAt(0).toUpperCase() + thread.itemType.slice(1).replace('_', ' ')
      : 'Costing item';
    return thread.itemLabel ? `${itemTypeLabel} — ${thread.itemLabel}` : itemTypeLabel;
  }

  /**
   * Notifies everyone with a stake in this thread — the itinerary's owner
   * and every distinct author who has posted in it — whenever a comment is
   * added, resolved, or reopened. In-app (bell icon) and email, both
   * best-effort per recipient so one bad address or a transport hiccup
   * never blocks the comment/resolve/reopen action that already succeeded
   * (same pattern as ItineraryService#requestLock).
   */
  private async notifyThreadEvent(
    itineraryId: string,
    thread: ItineraryComment,
    action: CommentThreadEmailParams['action'],
    currentUser: RequestUser | undefined,
    commentText?: string,
  ): Promise<void> {
    try {
      await this.doNotifyThreadEvent(itineraryId, thread, action, currentUser, commentText);
    } catch (err) {
      // Notification delivery is entirely best-effort — the comment itself
      // is already saved by the time this runs. Log and move on rather
      // than surfacing an unhandled rejection.
      this.logger.warn(`notifyThreadEvent failed for itinerary ${itineraryId}: ${(err as Error)?.message}`);
    }
  }

  private async doNotifyThreadEvent(
    itineraryId: string,
    thread: ItineraryComment,
    action: CommentThreadEmailParams['action'],
    currentUser: RequestUser | undefined,
    commentText?: string,
  ): Promise<void> {
    const itinerary = await this.itineraryRepo.findOne({ where: { id: itineraryId } });
    if (!itinerary) return;

    const actorId = currentUser?.id ?? null;
    const actorName = this.displayName(currentUser) ?? 'Someone';

    // Everyone who's touched this thread, plus the itinerary's owner —
    // deduped, minus whoever just triggered this event. Filtered to
    // well-formed uuids since createdBy can (rarely, via legacy imports)
    // hold a non-uuid value — see ItineraryService#create's dto.createdBy
    // fallback — and that would otherwise blow up the uuid-typed lookup
    // below.
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const recipientIds = new Set<string>();
    if (itinerary.createdBy && uuidRe.test(itinerary.createdBy)) recipientIds.add(itinerary.createdBy);
    for (const m of thread.messages ?? []) {
      if (m.authorId && uuidRe.test(m.authorId)) recipientIds.add(m.authorId);
    }
    // Super Admins are always stakeholders in comment activity, even on a
    // brand-new thread on the owner's own itinerary where recipientIds
    // would otherwise end up empty (owner comments, gets deleted below as
    // the actor, no one else has touched the thread yet). Without this,
    // doNotifyThreadEvent returns early and no notification — in-app or
    // email — is ever created for anyone, including the super admin.
    for (const admin of await this.findSuperAdmins()) {
      recipientIds.add(admin.id);
    }
    // @mentions in the comment text — resolved against every active user's
    // handle(s) (see buildMentionHandles) so "@jane.doe" or "@jdoe" pings
    // Jane even if she has never touched this thread before and therefore
    // wouldn't otherwise be a recipient. Only meaningful on a fresh
    // comment; resolve/reopen system messages don't carry free text to
    // scan.
    const mentionedIds = new Set<string>();
    if (action === 'commented' && commentText) {
      const handles = extractMentionHandles(commentText);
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
    }
    if (actorId) recipientIds.delete(actorId);
    if (recipientIds.size === 0) return;

    const label = this.targetLabel(thread);
    const itineraryUrl = buildFrontendUrl(
      thread.targetType === 'day' ? `/itinerary/plan/${itineraryId}` : `/itinerary/pricing/${itineraryId}`,
    );
    const titleVerb = action === 'commented' ? 'commented on' : action === 'resolved' ? 'resolved' : 'reopened';

    const recipients = await this.userRepo.find({ where: { id: In([...recipientIds]) } });

    await Promise.all([...recipientIds].map(async (userId) => {
      // A mentioned recipient gets the "mentioned you" flavor instead of
      // the generic "commented on" one, even if they'd also qualify as a
      // thread participant — being tagged is the more relevant reason
      // they're hearing about this.
      const isMention = mentionedIds.has(userId);
      const effectiveAction: CommentThreadEmailParams['action'] = isMention ? 'mentioned' : action;
      const notifType = isMention ? 'itinerary_comment_mentioned' : `itinerary_comment_${action}`;
      const verb = isMention ? 'mentioned you in' : titleVerb;

      try {
        await this.notificationService.notifyUser({
          userId,
          type: notifType,
          title: `${actorName} ${verb} ${label} — ${itinerary.title}`,
          message: action === 'commented' ? (commentText ?? undefined) : undefined,
          link: thread.targetType === 'day' ? `/itinerary/plan/${itineraryId}` : `/itinerary/pricing/${itineraryId}`,
        });
      } catch { /* in-app feed is best-effort */ }

      const user = recipients.find((u) => u.id === userId);
      if (!user?.email) return;
      try {
        const params: CommentThreadEmailParams = {
          recipientName: user.fullName || user.firstName || 'there',
          actorName,
          action: effectiveAction,
          itineraryTitle: itinerary.title,
          destination: itinerary.destination,
          targetLabel: label,
          commentText: action === 'commented' ? (commentText ?? null) : null,
          itineraryUrl,
        };
        await this.notificationService.sendEmail(
          user.email,
          `${actorName} ${verb} ${label} on ${itinerary.title}`,
          commentThreadHtml(params),
          commentThreadText(params),
        );
      } catch { /* best-effort */ }
    }));
  }

  // Normalizes a target into the sentinel-filled shape the unique index
  // relies on — see the NOTE on the entity for why NULLs can't be used
  // here. Also validates that the target shape matches its targetType.
  private normalizeTarget(target: ItineraryCommentTargetDto): {
    targetType: 'day' | 'costing_item';
    dayNumber: number;
    itemType: ItineraryCommentItemType | '';
    itemKey: string;
  } {
    if (target.targetType === 'day') {
      if (!target.dayNumber || target.dayNumber < 1) {
        throw new BadRequestException('dayNumber is required for a day comment');
      }
      return { targetType: 'day', dayNumber: target.dayNumber, itemType: '', itemKey: '' };
    }
    if (!target.itemType || !target.itemKey) {
      throw new BadRequestException('itemType and itemKey are required for a costing item comment');
    }
    return { targetType: 'costing_item', dayNumber: 0, itemType: target.itemType, itemKey: target.itemKey };
  }

  /** Every comment thread on this itinerary — the frontend groups these by day/item itself. */
  async listForItinerary(itineraryId: string): Promise<ItineraryComment[]> {
    return this.repo.find({
      where: { itineraryId },
      order: { updatedAt: 'DESC' },
    });
  }

  /** True if any thread on this itinerary is still open — gates Verify & Lock. */
  async hasUnresolved(itineraryId: string): Promise<boolean> {
    const count = await this.repo.count({ where: { itineraryId, status: 'open' } });
    return count > 0;
  }

  async countUnresolved(itineraryId: string): Promise<number> {
    return this.repo.count({ where: { itineraryId, status: 'open' } });
  }

  /**
   * Adds a comment, creating the thread on first use. Posting a new
   * comment to an already-resolved thread reopens it (a fresh comment
   * means there's something to look at again) — the icon flips back to
   * red automatically since it's driven by `status`.
   */
  async addComment(
    itineraryId: string,
    dto: CreateItineraryCommentDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryComment> {
    const { targetType, dayNumber, itemType, itemKey } = this.normalizeTarget(dto);

    let thread = await this.repo.findOne({
      where: { itineraryId, targetType, dayNumber, itemType, itemKey },
    });

    const message: ItineraryCommentMessage = {
      id: randomUUID(),
      authorId: currentUser?.id ?? null,
      authorName: this.displayName(currentUser),
      text: dto.text.trim(),
      type: 'comment',
      createdAt: new Date().toISOString(),
    };

    if (!thread) {
      thread = this.repo.create({
        itineraryId,
        targetType,
        dayNumber,
        itemType,
        itemKey,
        itemLabel: dto.itemLabel ?? null,
        status: 'open',
        messages: [message],
        createdBy: currentUser?.id ?? null,
        createdByName: this.displayName(currentUser),
      });
    } else {
      const wasResolved = thread.status === 'resolved';
      thread.messages = [...(thread.messages ?? []), message];
      if (wasResolved) {
        thread.messages.push({
          id: randomUUID(),
          authorId: currentUser?.id ?? null,
          authorName: this.displayName(currentUser),
          text: 'Reopened automatically — new comment added.',
          type: 'reopened',
          createdAt: new Date().toISOString(),
        });
      }
      thread.status = 'open';
      thread.resolvedBy = null;
      thread.resolvedByName = null;
      thread.resolvedAt = null;
      // Keep the most recent label the caller sent (a merged costing row's
      // display label can change as the underlying selections change).
      if (dto.itemLabel) thread.itemLabel = dto.itemLabel;
    }

    const saved = await this.repo.save(thread);
    // Fire-and-forget from the caller's perspective — comment/save already
    // succeeded, notification delivery shouldn't block or fail the request.
    void this.notifyThreadEvent(itineraryId, saved, 'commented', currentUser, message.text);
    return saved;
  }

  async resolve(
    itineraryId: string,
    commentId: string,
    dto: ResolveItineraryCommentDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryComment> {
    const thread = await this.findOwned(itineraryId, commentId);
    if (thread.status === 'resolved') {
      throw new BadRequestException('This issue is already resolved');
    }
    const now = new Date();
    thread.messages = [
      ...(thread.messages ?? []),
      {
        id: randomUUID(),
        authorId: currentUser?.id ?? null,
        authorName: this.displayName(currentUser),
        text: dto.note?.trim() || 'Marked as resolved.',
        type: 'resolved',
        createdAt: now.toISOString(),
      },
    ];
    thread.status = 'resolved';
    thread.resolvedBy = currentUser?.id ?? null;
    thread.resolvedByName = this.displayName(currentUser);
    thread.resolvedAt = now;
    const saved = await this.repo.save(thread);
    void this.notifyThreadEvent(itineraryId, saved, 'resolved', currentUser);
    return saved;
  }

  async reopen(
    itineraryId: string,
    commentId: string,
    dto: ReopenItineraryCommentDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryComment> {
    const thread = await this.findOwned(itineraryId, commentId);
    if (thread.status === 'open') {
      throw new BadRequestException('This issue is already open');
    }
    thread.messages = [
      ...(thread.messages ?? []),
      {
        id: randomUUID(),
        authorId: currentUser?.id ?? null,
        authorName: this.displayName(currentUser),
        text: dto.note?.trim() || 'Reopened.',
        type: 'reopened',
        createdAt: new Date().toISOString(),
      },
    ];
    thread.status = 'open';
    thread.resolvedBy = null;
    thread.resolvedByName = null;
    thread.resolvedAt = null;
    const saved = await this.repo.save(thread);
    void this.notifyThreadEvent(itineraryId, saved, 'reopened', currentUser);
    return saved;
  }

  private async findOwned(itineraryId: string, commentId: string): Promise<ItineraryComment> {
    const thread = await this.repo.findOne({ where: { id: commentId, itineraryId } });
    if (!thread) throw new NotFoundException('Comment thread not found');
    return thread;
  }
}