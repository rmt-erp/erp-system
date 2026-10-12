import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

/**
 * A specific user's own Gmail credentials (see UserGmailCredential /
 * UserGmailCredentialService#getCredentialForSend). When passed to send(),
 * the mail is authenticated AND sent as this Gmail account — not the shared
 * SMTP_* mailbox — so the recipient sees this user's own address as "From".
 */
export interface GmailSenderOverride {
  gmailAddress: string;
  appPassword: string;
  /** Optional display name, e.g. the user's full name — falls back to the Gmail address itself. */
  displayName?: string;
}

export interface SendMailOptions {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html: string;
  attachments?: MailAttachment[];
  /** Explicit Message-ID (with angle brackets) so a later email can reply into this one's thread. */
  messageId?: string;
  /** Message-ID this email replies to — makes mail clients group it under that email's thread. */
  inReplyTo?: string;
  /**
   * Send via this user's own Gmail account instead of the shared SMTP_* env
   * config below. Pass this whenever the caller knows which user is doing
   * the sending (ItineraryService#sendPlanEmail, BookingsService#sendEmail)
   * and that user has connected a Gmail App Password on their Profile page.
   */
  senderOverride?: GmailSenderOverride;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  /**
   * Fallback transporter used when a call to send() has no `senderOverride`
   * (e.g. a user hasn't connected their own Gmail yet, or a caller that has
   * no concept of "the sending user" at all). Built once at startup from the
   * shared SMTP_* env vars, same as before this feature existed.
   */
  private readonly defaultTransporter: nodemailer.Transporter;

  constructor() {
    this.defaultTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }

  /**
   * One Gmail SMTP transporter per send, built from that user's own
   * address + App Password (Google Account -> Security -> App Passwords —
   * this is NOT the user's normal Gmail login password, Gmail rejects
   * third-party SMTP logins with the real password once 2-Step Verification
   * is on). `service: 'gmail'` is nodemailer's built-in shorthand for
   * smtp.gmail.com:465 over TLS, so callers never have to know Gmail's SMTP
   * host/port themselves.
   *
   * Built fresh per call rather than cached/pooled: credentials differ per
   * user and per send, and a plain (non-pooled) nodemailer transport already
   * opens/authenticates/closes its own connection per sendMail call, so
   * there's no persistent connection to manage or leak here.
   */
  private buildGmailTransporter(sender: GmailSenderOverride): nodemailer.Transporter {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: sender.gmailAddress,
        pass: sender.appPassword,
      },
    });
  }

  async send(options: SendMailOptions): Promise<{ messageId: string }> {
    const sender = options.senderOverride;
    const transporter = sender ? this.buildGmailTransporter(sender) : this.defaultTransporter;

    const fromName = sender?.displayName ?? process.env.MAIL_FROM_NAME ?? 'Travel Desk';
    const fromEmail = sender?.gmailAddress ?? process.env.MAIL_FROM_EMAIL ?? process.env.SMTP_USER;

    try {
      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: options.to.join(','),
        cc: options.cc?.join(','),
        bcc: options.bcc?.join(','),
        ...(options.messageId ? { messageId: options.messageId } : {}),
        ...(options.inReplyTo ? { inReplyTo: options.inReplyTo, references: options.inReplyTo } : {}),
        subject: options.subject,
        html: options.html,
        attachments: options.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType ?? 'application/pdf',
        })),
      });
      this.logger.log(
        `Mail sent${sender ? ` (via ${sender.gmailAddress})` : ''}: ${info.messageId} -> ${options.to.join(', ')}`,
      );
      return { messageId: info.messageId };
    } catch (err: any) {
      this.logger.error(`Failed to send mail to ${options.to.join(', ')}${sender ? ` via ${sender.gmailAddress}` : ''}`);
      // Gmail's auth failure (bad/revoked App Password, 2FA not enabled,
      // "less secure app" style rejection) surfaces as a generic-looking
      // SMTP error from nodemailer — rethrow a clearer message for this
      // specific, very common case so it doesn't just look like "email is
      // broken" to the user.
      if (sender && (err?.responseCode === 535 || /invalid login|username and password not accepted/i.test(err?.message ?? ''))) {
        throw new Error(
          `Gmail rejected the App Password for ${sender.gmailAddress}. Double-check it in Profile → ` +
            `Send email as me — it may have been revoked, or 2-Step Verification may not be enabled on that ` +
            `Google Account (required for App Passwords).`,
        );
      }
      throw err;
    }
  }
}