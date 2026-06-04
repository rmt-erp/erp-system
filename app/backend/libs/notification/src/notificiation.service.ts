import { Inject, Injectable, Logger } from '@nestjs/common';
import { EMAIL_PROVIDER } from './notification.constants';
import { IEmailProvider, NotificationPayload } from './interfaces/notification.interfaces';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @Inject(EMAIL_PROVIDER)
    private readonly emailProvider: IEmailProvider,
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
}