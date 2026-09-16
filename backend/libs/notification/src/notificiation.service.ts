import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EMAIL_PROVIDER } from './notification.constants';
import { IEmailProvider, NotificationPayload } from './interfaces/notification.interfaces';
import { InAppNotification, InAppNotificationType } from './entities/in-app-notification.entity';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @Inject(EMAIL_PROVIDER)
    private readonly emailProvider: IEmailProvider,

    @InjectRepository(InAppNotification)
    private readonly inAppNotificationRepository: Repository<InAppNotification>,
  ) {}

  /**
   * Generic dispatch — route by notification type.
   * Add `case 'sms':` or `case 'push':` here as new channels arrive.
   */
  async send(payload: NotificationPayload): Promise<void> {
    switch (payload.type) {
      case 'email':
        if (!payload.email) {
          this.logger.warn('send() called with type=email but no email payload');
          return;
        }
        await this.emailProvider.sendEmail(payload.email);
        break;

      default:
        this.logger.warn(`Unknown notification type: ${(payload as any).type}`);
    }
  }

  // ── Convenience helpers ────────────────────────────────────────────────────

  /** Send a plain email directly without wrapping in NotificationPayload */
  async sendEmail(
    to: string | string[],
    subject: string,
    html: string,
    text?: string,
  ): Promise<void> {
    await this.send({
      type: 'email',
      email: { to, subject, html, text },
    });
  }

  // ── In-app feed (HeaderNotificationMenu) ─────────────────────────────────
  //
  // Second channel on the same service rather than a separate pipeline —
  // schedulers and event hooks call this alongside (or instead of)
  // sendEmail() so the bell icon and the inbox stay backed by the same
  // source of truth.

  /** Create a persisted in-app notification for one user. */
  async notifyUser(data: {
    userId: string;
    type: InAppNotificationType;
    title: string;
    message?: string;
    link?: string;
  }): Promise<InAppNotification> {
    const notification = this.inAppNotificationRepository.create({
      userId: data.userId,
      type: data.type,
      title: data.title,
      message: data.message ?? null,
      link: data.link ?? null,
    });
    return this.inAppNotificationRepository.save(notification);
  }

  /** Most recent notifications for a user, newest first. Paginated via limit/offset for the full notifications page; the header bell just uses the default limit with offset 0. */
  async listForUser(userId: string, limit = 20, offset = 0): Promise<InAppNotification[]> {
    return this.inAppNotificationRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
  }

  /** Total notification count for a user (read + unread) — backs the "Load more" affordance on the full notifications page. */
  async countForUser(userId: string): Promise<number> {
    return this.inAppNotificationRepository.count({ where: { userId } });
  }

  // ── Admin-wide feed ────────────────────────────────────────────────────
  //
  // Powers the "Team Activity" panel on the dashboard for super_admin/admin
  // roles — everyone else only ever sees their own feed via listForUser
  // above. Deliberately NOT permission-gated in here: this service has no
  // concept of the caller's role, so the controller (NotificationsController
  // in api-gateway, which does have the current user's roles from the JWT)
  // is responsible for only reaching these methods for an admin caller.
  // Returns bare InAppNotification rows (recipient is just a userId) — the
  // caller enriches with a display name by joining against the users table
  // itself, since this lib intentionally doesn't depend on @app/auth.

  /** Most recent notifications across every user, newest first. */
  async listAllRecent(limit = 30, offset = 0): Promise<InAppNotification[]> {
    return this.inAppNotificationRepository.find({
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
  }

  /** Total notification count across every user — backs "Load more" on the admin view. */
  async countAllRecent(): Promise<number> {
    return this.inAppNotificationRepository.count();
  }

  async unreadCount(userId: string): Promise<number> {
    return this.inAppNotificationRepository.count({ where: { userId, isRead: false } });
  }

  /** Marks one notification read — scoped to userId so no user can mark another's. */
  async markRead(id: string, userId: string): Promise<void> {
    await this.inAppNotificationRepository.update({ id, userId }, { isRead: true });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.inAppNotificationRepository.update({ userId, isRead: false }, { isRead: true });
  }
}