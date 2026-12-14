import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { hasSuperAdminRole } from '@app/auth';
import { EmailLog, EmailLogStatus } from '../entities/email-log.entity';
import { EmailLogAttachment } from '../entities/email-log-attachment.entity';
import { EmailLogQueryDto } from '../dto/email-log-query.dto';

/** A real (non-inline) file that went out with the email — see EmailLogAttachment. */
export interface RecordEmailLogAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface RecordEmailLogInput {
  sourceType?: string;
  /** Department the email is filed under (stay / transport / flight / guide / suppliers / itinerary / agent / customer / vendor / other). */
  department?: string;
  itineraryId?: string | null;
  /** The booking the email was sent from, when it is a booking email. */
  bookingId?: string | null;
  sourceTitle?: string | null;
  templateId?: string | null;
  templateName?: string | null;
  design?: string;
  to: string[];
  cc?: string[];
  replyTo?: string | null;
  subject: string;
  bodyHtml: string;
  attachmentFilename?: string | null;
  /** The files that were attached — stored so the log can show / download / delete them. Never include the inline signature image. */
  attachments?: RecordEmailLogAttachment[];
  status: EmailLogStatus;
  errorMessage?: string | null;
  sentByUserId?: string | null;
  sentByName?: string | null;
  /** B2B vs B2C recipient classification — see EmailLog entity doc comment. */
  recipientType?: 'b2c_customer' | 'b2b_agent' | 'other';
  recipientName?: string | null;
  customerId?: string | null;
  leadId?: string | null;
  agentId?: string | null;
}

/**
 * Who is looking at the logs. Every signed-in user may VIEW every email log (read-only); only the sender of an email,
 * or a Super Admin, may delete a stored attachment. The CRM per-customer / lead / agent timelines stay limited to
 * what the viewer sent themselves (see `scope`).
 */
export interface EmailLogViewer {
  id: string;
  roles?: string[];
}

/** An attachment as the API lists it — everything except the file bytes. */
export interface EmailLogAttachmentInfo {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export type EmailLogWithAttachments = EmailLog & { attachments: EmailLogAttachmentInfo[] };

export interface PaginatedEmailLogs {
  data: EmailLogWithAttachments[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class EmailLogService {
  private readonly logger = new Logger(EmailLogService.name);

  constructor(
    @InjectRepository(EmailLog)
    private readonly repo: Repository<EmailLog>,
    @InjectRepository(EmailLogAttachment)
    private readonly attachmentRepo: Repository<EmailLogAttachment>,
  ) {}

  // ── Writing ───────────────────────────────────────────────────────────────

  /** The comma list the legacy `attachment_filename` column holds (it is varchar(255), so it is cut to fit). */
  private joinNames(names: string[]): string | null {
    const joined = names.filter(Boolean).join(', ');
    if (!joined) return null;
    return joined.length > 255 ? `${joined.slice(0, 252)}...` : joined;
  }

  /**
   * Always called — win or lose — by whatever send flow just attempted a
   * MailService.send(), so the Email Logs page is a complete record of
   * every attempt, not just the successful ones.
   */
  async record(input: RecordEmailLogInput): Promise<EmailLog> {
    const files = (input.attachments ?? []).filter((a) => a?.filename && a.content);
    const log = this.repo.create({
      sourceType: input.sourceType ?? 'itinerary',
      department: input.department ?? 'other',
      itineraryId: input.itineraryId ?? null,
      bookingId: input.bookingId ?? null,
      sourceTitle: input.sourceTitle ?? null,
      templateId: input.templateId ?? null,
      templateName: input.templateName ?? null,
      design: input.design ?? 'classic',
      to: input.to,
      cc: input.cc ?? [],
      replyTo: input.replyTo ?? null,
      subject: input.subject,
      bodyHtml: input.bodyHtml,
      attachmentFilename: input.attachmentFilename ?? this.joinNames(files.map((f) => f.filename)),
      status: input.status,
      errorMessage: input.errorMessage ?? null,
      sentByUserId: input.sentByUserId ?? null,
      sentByName: input.sentByName ?? null,
      recipientType: input.recipientType ?? 'other',
      recipientName: input.recipientName ?? null,
      customerId: input.customerId ?? null,
      leadId: input.leadId ?? null,
      agentId: input.agentId ?? null,
    });
    const saved = await this.repo.save(log);

    // Keeping the files is best-effort: the email is already out, so a storage hiccup must never turn
    // a successful send into an error for the person who clicked Send.
    if (files.length) {
      try {
        await this.attachmentRepo.insert(
          files.map((f) => ({
            emailLogId: saved.id,
            filename: f.filename.slice(0, 255),
            contentType: (f.contentType ?? 'application/octet-stream').slice(0, 150),
            sizeBytes: f.content.length,
            content: f.content,
          })),
        );
      } catch (err: any) {
        this.logger.warn(`Could not store the attachments of email log ${saved.id}: ${err?.message ?? err}`);
      }
    }
    return saved;
  }

  // ── Reading (always scoped to the viewer) ─────────────────────────────────

  private seesAll(viewer: EmailLogViewer): boolean {
    return hasSuperAdminRole(viewer.roles);
  }

  /**
   * Everyone sees every email log (view only). The one exception is the CRM timelines (a customer / lead / agent
   * filter): they keep showing a non-super-admin only the emails that user sent, as before.
   */
  private scope(
    qb: SelectQueryBuilder<EmailLog>,
    viewer: EmailLogViewer,
    requestedUserId?: string,
    ownOnly = false,
  ) {
    if (this.seesAll(viewer) || !ownOnly) {
      if (requestedUserId) qb.andWhere('log.sentByUserId = :scopeUserId', { scopeUserId: requestedUserId });
      return;
    }
    qb.andWhere('log.sentByUserId = :scopeUserId', { scopeUserId: viewer.id });
  }

  private async attachmentsByLog(logIds: string[]): Promise<Map<string, EmailLogAttachmentInfo[]>> {
    const map = new Map<string, EmailLogAttachmentInfo[]>();
    if (!logIds.length) return map;
    // `content` is select:false, so the bytes are never loaded for a list.
    const rows = await this.attachmentRepo.find({
      where: { emailLogId: In(logIds) },
      order: { createdAt: 'ASC', filename: 'ASC' },
    });
    for (const r of rows) {
      const list = map.get(r.emailLogId) ?? [];
      list.push({ id: r.id, filename: r.filename, contentType: r.contentType, sizeBytes: r.sizeBytes });
      map.set(r.emailLogId, list);
    }
    return map;
  }

  async findAll(query: EmailLogQueryDto, viewer: EmailLogViewer): Promise<PaginatedEmailLogs> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const qb = this.repo.createQueryBuilder('log')
      .orderBy('log.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    this.scope(qb, viewer, query.sentByUserId, !!(query.customerId || query.leadId || query.agentId));

    if (query.status) qb.andWhere('log.status = :status', { status: query.status });
    if (query.department) qb.andWhere('log.department = :department', { department: query.department });
    if (query.itineraryId) qb.andWhere('log.itineraryId = :itineraryId', { itineraryId: query.itineraryId });
    if (query.bookingId) qb.andWhere('log.bookingId = :bookingId', { bookingId: query.bookingId });
    if (query.recipientType) qb.andWhere('log.recipientType = :recipientType', { recipientType: query.recipientType });
    if (query.customerId) qb.andWhere('log.customerId = :customerId', { customerId: query.customerId });
    if (query.leadId) qb.andWhere('log.leadId = :leadId', { leadId: query.leadId });
    if (query.agentId) qb.andWhere('log.agentId = :agentId', { agentId: query.agentId });

    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        `(log.subject ILIKE :term
          OR log.sourceTitle ILIKE :term
          OR log.recipientName ILIKE :term
          OR log.attachmentFilename ILIKE :term
          OR log.sentByName ILIKE :term
          OR log.to::text ILIKE :term)`,
        { term },
      );
    }

    if (query.dateFrom) qb.andWhere('log.createdAt >= :dateFrom', { dateFrom: new Date(query.dateFrom) });
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('log.createdAt <= :dateTo', { dateTo: end });
    }

    const [rows, total] = await qb.getManyAndCount();
    const files = await this.attachmentsByLog(rows.map((r) => r.id));
    const data = rows.map((r) => Object.assign(r, { attachments: files.get(r.id) ?? [] }));
    return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  /** Any email log, for any signed-in user (view only — deleting stays with the sender / a Super Admin). */
  private async findScoped(id: string, _viewer: EmailLogViewer): Promise<EmailLog> {
    const log = await this.repo.findOne({ where: { id } });
    if (!log) throw new NotFoundException('Email log not found');
    return log;
  }

  async findOne(id: string, viewer: EmailLogViewer): Promise<EmailLogWithAttachments> {
    const log = await this.findScoped(id, viewer);
    const files = await this.attachmentsByLog([log.id]);
    return Object.assign(log, { attachments: files.get(log.id) ?? [] });
  }

  async stats(viewer: EmailLogViewer): Promise<{
    total: number;
    sent: number;
    failed: number;
    b2bAgent: number;
    b2cCustomer: number;
    other: number;
    byDepartment: Record<string, number>;
  }> {
    const base = () => {
      const qb = this.repo.createQueryBuilder('log');
      this.scope(qb, viewer);
      return qb;
    };
    const [total, sent, failed, b2bAgent, b2cCustomer, other, deptRows] = await Promise.all([
      base().getCount(),
      base().andWhere('log.status = :s', { s: EmailLogStatus.SENT }).getCount(),
      base().andWhere('log.status = :s', { s: EmailLogStatus.FAILED }).getCount(),
      base().andWhere('log.recipientType = :t', { t: 'b2b_agent' }).getCount(),
      base().andWhere('log.recipientType = :t', { t: 'b2c_customer' }).getCount(),
      base().andWhere('log.recipientType = :t', { t: 'other' }).getCount(),
      base().select('log.department', 'department').addSelect('COUNT(*)', 'count').groupBy('log.department').getRawMany<{ department: string; count: string }>(),
    ]);
    const byDepartment: Record<string, number> = {};
    for (const r of deptRows) byDepartment[r.department] = Number(r.count);
    return { total, sent, failed, b2bAgent, b2cCustomer, other, byDepartment };
  }

  // ── Attachments ───────────────────────────────────────────────────────────

  /** The stored bytes of one attachment, for download / preview. */
  async getAttachment(logId: string, attachmentId: string, viewer: EmailLogViewer): Promise<EmailLogAttachment> {
    await this.findScoped(logId, viewer);
    const file = await this.attachmentRepo
      .createQueryBuilder('a')
      .addSelect('a.content')
      .where('a.id = :attachmentId AND a.emailLogId = :logId', { attachmentId, logId })
      .getOne();
    if (!file) throw new NotFoundException('Attachment not found');
    return file;
  }

  /**
   * Deletes one stored attachment from the log. Only the stored copy goes — the email that was already
   * sent is untouched. The owner of the email, or a super admin, may do this.
   */
  async deleteAttachment(logId: string, attachmentId: string, viewer: EmailLogViewer): Promise<EmailLogWithAttachments> {
    const log = await this.findScoped(logId, viewer);
    if (!this.seesAll(viewer) && log.sentByUserId !== viewer.id) {
      throw new ForbiddenException('You can only delete attachments from your own emails');
    }
    const res = await this.attachmentRepo.delete({ id: attachmentId, emailLogId: logId });
    if (!res.affected) throw new NotFoundException('Attachment not found');

    // Keep the one-line file list on the log in step with what is really still stored.
    const files = await this.attachmentsByLog([logId]);
    const left = files.get(logId) ?? [];
    await this.repo.update({ id: logId }, { attachmentFilename: this.joinNames(left.map((f) => f.filename)) });
    log.attachmentFilename = this.joinNames(left.map((f) => f.filename));
    return Object.assign(log, { attachments: left });
  }
}