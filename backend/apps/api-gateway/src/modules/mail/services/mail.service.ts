import { BadGatewayException, BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash } from 'crypto';
import * as nodemailer from 'nodemailer';
import { MailThread } from '../entities/mail-thread.entity';

/** Gmail stops grouping at 100 messages per conversation — start a fresh thread a little before that. */
const THREAD_MAX_MESSAGES = 90;
/** How many Message-IDs a thread remembers for the References header (the root is always kept). */
const THREAD_MAX_REFERENCES = 15;

const stripRe = (subject: string) => subject.replace(/^(\s*(re|fwd?)\s*:\s*)+/i, '').trim();
const withRe = (subject: string) => `Re: ${stripRe(subject)}`;
const normAddress = (a: string) => a.trim().toLowerCase();

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
  /**
   * Content-ID. When set, the file is attached INLINE so the HTML can show it with <img src="cid:...">
   * (used for the sender's email signature image) instead of appearing as a downloadable attachment.
   */
  cid?: string;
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
  /**
   * Display name for the "From" line when the email goes out through the SHARED mailbox (no senderOverride),
   * e.g. the office user's own name. Ignored when senderOverride is used (it carries its own displayName).
   */
  fromName?: string;
  /** Reply-To address — replies go here instead of to the shared mailbox. */
  replyTo?: string;
  /**
   * Send this e-mail on its own instead of inside the running conversation with the recipient(s).
   * By default every e-mail to the same address (from the same mailbox) is threaded — see MailService#send.
   */
  noThread?: boolean;
  /**
   * Keep this e-mail in a conversation identified by THIS key instead of the default "same mailbox + same
   * recipients". Every e-mail sent with the same `threadScope` lands in one thread no matter who sent it or
   * who is in To/CC — e.g. `booking:<id>:vendor:<id>:stay` = one thread per hotel per booking, so the same
   * hotel on another booking gets its own thread. Without it, behaviour is unchanged.
   */
  threadScope?: string;
  /**
   * Opt-in. In a running conversation the e-mail normally goes out with the conversation's subject ("Re: <first subject>").
   * With this set, the subject given in `subject` is used as it is (the e-mail is still sent as a reply inside the
   * conversation). Without it, behaviour is unchanged.
   */
  keepSubject?: boolean;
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
  /** "host:port" of the shared mailbox — only used to make error messages specific. */
  private readonly smtpLabel: string;

  /**
   * The shared mailbox uses the SAME SMTP_* settings and defaults as the app's existing notification
   * mailer (libs/notification → NodemailerProvider), so if that one works, this one works too:
   *  - SMTP_HOST defaults to smtp.gmail.com (it used to have no default, so an unset SMTP_HOST made
   *    every shared-mailbox email try localhost and fail);
   *  - STARTTLS is enforced on port 587;
   *  - certificate checking is off by default, like the notification mailer — set
   *    SMTP_TLS_REJECT_UNAUTHORIZED=true to switch it on.
   */
  constructor(
    @InjectRepository(MailThread)
    private readonly threadRepo: Repository<MailThread>,
  ) {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT ?? 587);
    const secure = process.env.SMTP_SECURE === 'true';
    this.smtpLabel = `${host}:${port}`;
    this.defaultTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: !secure && port === 587,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
      tls: { rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED === 'true' },
    });
    this.logger.log(
      `Shared mailbox → ${this.smtpLabel}, secure: ${secure}, login: ${process.env.SMTP_USER ? 'yes' : 'NO (SMTP_USER not set)'}`,
    );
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

  /** Threading is on unless MAIL_THREAD_BY_RECIPIENT=false. */
  private threadingEnabled(options: SendMailOptions): boolean {
    return process.env.MAIL_THREAD_BY_RECIPIENT !== 'false' && !options.noThread && options.to.length > 0;
  }

  private threadKeyOf(fromEmail: string | undefined, to: string[], scope?: string) {
    const sender = normAddress(fromEmail ?? '');
    const recipients = [...new Set(to.map(normAddress).filter(Boolean))].sort().join(',');
    // A scoped thread is identified by its scope alone (the "scope:" prefix keeps it apart from the
    // sender|recipients keys, so the two kinds can never collide).
    const key = scope
      ? createHash('sha1').update(`scope:${scope}`).digest('hex')
      : createHash('sha1').update(`${sender}|${recipients}`).digest('hex');
    return { sender, recipients, key };
  }

  /**
   * Subject the next e-mail of this scoped conversation will go out with ("Re: <first subject>"), or null when
   * the conversation has not started yet. Lets a compose screen show the subject that will really be sent.
   */
  async threadSubjectFor(scope: string): Promise<string | null> {
    if (process.env.MAIL_THREAD_BY_RECIPIENT === 'false') return null;
    const thread = await this.findThread(this.threadKeyOf(undefined, [], scope).key);
    return thread ? withRe(thread.rootSubject) : null;
  }

  /** The running conversation with these recipients, or null. Never throws — mail must go out even if this fails. */
  private async findThread(key: string): Promise<MailThread | null> {
    try {
      const thread = await this.threadRepo.findOne({ where: { threadKey: key } });
      return thread && thread.messageCount < THREAD_MAX_MESSAGES ? thread : null;
    } catch (err: any) {
      this.logger.warn(`Mail threading lookup failed (is the mail_threads table created?): ${err?.message ?? err}`);
      return null;
    }
  }

  /** Remembers a sent e-mail as part of its conversation. Never throws. */
  private async rememberInThread(
    keyInfo: { sender: string; recipients: string; key: string },
    existing: MailThread | null,
    subject: string,
    messageId: string | undefined,
    /** A scoped thread that starts as a reply to an e-mail sent before the thread existed: keep that e-mail as the root. */
    anchorId?: string,
  ): Promise<void> {
    if (!messageId) return;
    try {
      if (existing) {
        const ids = existing.messageIds.split(' ').filter(Boolean);
        if (!ids.includes(messageId)) ids.push(messageId);
        const kept = ids.length > THREAD_MAX_REFERENCES ? [ids[0], ...ids.slice(-(THREAD_MAX_REFERENCES - 1))] : ids;
        existing.messageIds = kept.join(' ');
        existing.messageCount = (existing.messageCount ?? 1) + 1;
        await this.threadRepo.save(existing);
        return;
      }
      // No usable thread yet (none, or the old one is full): this e-mail starts a new conversation.
      await this.threadRepo.delete({ threadKey: keyInfo.key });
      await this.threadRepo.insert({
        threadKey: keyInfo.key,
        senderEmail: keyInfo.sender.slice(0, 255),
        recipientEmails: keyInfo.recipients.slice(0, 1000),
        rootSubject: stripRe(subject).slice(0, 998) || subject.slice(0, 998),
        messageIds: anchorId && anchorId !== messageId ? `${anchorId} ${messageId}` : messageId,
        messageCount: anchorId && anchorId !== messageId ? 2 : 1,
      });
    } catch (err: any) {
      this.logger.warn(`Mail threading update failed: ${err?.message ?? err}`);
    }
  }

  /**
   * Sends one e-mail.
   *
   * CONVERSATION THREADING: every e-mail to the same recipient(s) from the same mailbox goes out as a reply
   * inside one conversation, so the recipient sees the whole history in a single thread. The first e-mail
   * keeps its own subject; every later one reuses that subject ("Re: …") and carries In-Reply-To /
   * References — mail clients (Gmail in particular) only group messages whose subject matches. An e-mail
   * that already sets `inReplyTo` itself (the vendor Final booking email) keeps that parent. Set
   * `noThread: true` on a call — or MAIL_THREAD_BY_RECIPIENT=false in the environment — to switch it off.
   */
  async send(options: SendMailOptions): Promise<{ messageId: string; subject: string }> {
    const sender = options.senderOverride;
    const transporter = sender ? this.buildGmailTransporter(sender) : this.defaultTransporter;

    // Quotes / line breaks in a display name would break the From header.
    const fromName = (
      sender?.displayName ?? options.fromName ?? process.env.MAIL_FROM_NAME ?? process.env.SMTP_FROM_NAME ?? 'Travel Desk'
    ).replace(/["\r\n]+/g, ' ').trim();
    const fromEmail =
      sender?.gmailAddress ?? process.env.MAIL_FROM_EMAIL ?? process.env.SMTP_FROM_EMAIL ?? process.env.SMTP_USER;

    // Conversation threading (see above). `thread` stays null when there is no earlier e-mail to reply into.
    const threading = this.threadingEnabled(options);
    const keyInfo = this.threadKeyOf(fromEmail, options.to, options.threadScope);
    const thread = threading ? await this.findThread(keyInfo.key) : null;
    const threadIds = thread ? thread.messageIds.split(' ').filter(Boolean) : [];
    const subject = thread && !options.keepSubject ? withRe(thread.rootSubject) : options.subject;
    // A scoped conversation always replies to its newest message; otherwise an explicit parent wins.
    const lastThreadId = threadIds.length ? threadIds[threadIds.length - 1] : undefined;
    const inReplyTo =
      options.threadScope && lastThreadId ? lastThreadId : (options.inReplyTo ?? lastThreadId);
    const references = [...new Set([...threadIds, ...(options.inReplyTo ? [options.inReplyTo] : [])])];

    try {
      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        ...(options.replyTo ? { replyTo: options.replyTo } : {}),
        to: options.to.join(','),
        cc: options.cc?.join(','),
        bcc: options.bcc?.join(','),
        ...(options.messageId ? { messageId: options.messageId } : {}),
        ...(inReplyTo ? { inReplyTo, references: references.length ? references : [inReplyTo] } : {}),
        subject,
        html: options.html,
        attachments: options.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType ?? 'application/pdf',
          ...(a.cid ? { cid: a.cid, contentDisposition: 'inline' as const } : {}),
        })),
      });
      this.logger.log(
        `Mail sent${sender ? ` (via ${sender.gmailAddress})` : ''}: ${info.messageId} -> ${options.to.join(', ')}`,
      );
      if (threading) {
        await this.rememberInThread(
          keyInfo,
          thread,
          options.subject,
          info.messageId,
          options.threadScope ? options.inReplyTo : undefined,
        );
      }
      return { messageId: info.messageId, subject };
    } catch (err: any) {
      this.logger.error(
        `Failed to send mail to ${options.to.join(', ')}${sender ? ` via ${sender.gmailAddress}` : ` via shared mailbox ${this.smtpLabel}`}: ` +
          `${err?.code ?? ''} ${err?.responseCode ?? ''} ${err?.message ?? err}`.replace(/\s+/g, ' '),
      );
      // Gmail's auth failure (bad/revoked App Password, 2FA not enabled,
      // "less secure app" style rejection) surfaces as a generic-looking
      // SMTP error from nodemailer — rethrow a clearer message for this
      // specific, very common case so it doesn't just look like "email is
      // broken" to the user.
      if (sender && (err?.responseCode === 535 || /invalid login|username and password not accepted/i.test(err?.message ?? ''))) {
        throw new BadRequestException(
          `Gmail rejected the App Password for ${sender.gmailAddress}. Double-check it in Profile → ` +
            `Send email as me — it may have been revoked, or 2-Step Verification may not be enabled on that ` +
            `Google Account (required for App Passwords).`,
        );
      }
      // The app's global exception filter turns any plain Error into "Internal server error", which
      // hides the real reason from the person who clicked Send. HttpExceptions keep their message.
      if (!sender) {
        const code = String(err?.code ?? '');
        if (code === 'EAUTH' || err?.responseCode === 535) {
          throw new BadGatewayException(
            'The company mailbox rejected its login. Ask an admin to check SMTP_USER / SMTP_PASS (for Gmail this must be an App Password).',
          );
        }
        if (['ECONNECTION', 'ECONNREFUSED', 'ESOCKET', 'ETIMEDOUT', 'ENOTFOUND', 'EDNS', 'ECONNRESET'].includes(code)) {
          throw new BadGatewayException(
            `Could not reach the mail server (${this.smtpLabel}). Ask an admin to check SMTP_HOST / SMTP_PORT / SMTP_SECURE.`,
          );
        }
        throw new BadGatewayException(
          `The mail server did not accept the email${err?.response ? `: ${String(err.response).slice(0, 200)}` : err?.message ? `: ${String(err.message).slice(0, 200)}` : '.'}`,
        );
      }
      throw new BadGatewayException(
        `Gmail did not accept the email${err?.message ? `: ${String(err.message).slice(0, 200)}` : '.'}`,
      );
    }
  }
}