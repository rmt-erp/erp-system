import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailLog, EmailLogStatus } from '../entities/email-log.entity';
import { EmailLogQueryDto } from '../dto/email-log-query.dto';

export interface RecordEmailLogInput {
  sourceType?: string;
  itineraryId?: string | null;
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
  status: EmailLogStatus;
  errorMessage?: string | null;
  sentByUserId?: string | null;
  sentByName?: string | null;
}

export interface PaginatedEmailLogs {
  data: EmailLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class EmailLogService {
  constructor(
    @InjectRepository(EmailLog)
    private readonly repo: Repository<EmailLog>,
  ) {}

  /**
   * Always called — win or lose — by whatever send flow just attempted a
   * MailService.send(), so the Sent Emails page is a complete record of
   * every attempt, not just the successful ones.
   */
  record(input: RecordEmailLogInput): Promise<EmailLog> {
    const log = this.repo.create({
      sourceType: input.sourceType ?? 'itinerary',
      itineraryId: input.itineraryId ?? null,
      sourceTitle: input.sourceTitle ?? null,
      templateId: input.templateId ?? null,
      templateName: input.templateName ?? null,
      design: input.design ?? 'classic',
      to: input.to,
      cc: input.cc ?? [],
      replyTo: input.replyTo ?? null,
      subject: input.subject,
      bodyHtml: input.bodyHtml,
      attachmentFilename: input.attachmentFilename ?? null,
      status: input.status,
      errorMessage: input.errorMessage ?? null,
      sentByUserId: input.sentByUserId ?? null,
      sentByName: input.sentByName ?? null,
    });
    return this.repo.save(log);
  }

  async findAll(query: EmailLogQueryDto): Promise<PaginatedEmailLogs> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 20;
    const skip = (page - 1) * limit;

    const qb = this.repo.createQueryBuilder('log')
      .orderBy('log.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.status) qb.andWhere('log.status = :status', { status: query.status });
    if (query.itineraryId) qb.andWhere('log.itineraryId = :itineraryId', { itineraryId: query.itineraryId });

    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        `(log.subject ILIKE :term
          OR log.sourceTitle ILIKE :term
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

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async findOne(id: string): Promise<EmailLog> {
    const log = await this.repo.findOne({ where: { id } });
    if (!log) throw new NotFoundException('Email log not found');
    return log;
  }

  async stats(): Promise<{ total: number; sent: number; failed: number }> {
    const [total, sent, failed] = await Promise.all([
      this.repo.count(),
      this.repo.count({ where: { status: EmailLogStatus.SENT } }),
      this.repo.count({ where: { status: EmailLogStatus.FAILED } }),
    ]);
    return { total, sent, failed };
  }
}