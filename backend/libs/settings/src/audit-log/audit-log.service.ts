import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AuditLog } from "./audit-log.entity";
import { CreateAuditLogDto, GetAuditLogsDto } from "./audit-log.dto";

export interface PaginatedAuditLogs {
  data: AuditLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
  ) {}

  async createLog(logData: CreateAuditLogDto): Promise<AuditLog> {
    const log = this.auditLogRepository.create(logData);
    return this.auditLogRepository.save(log);
  }

  async getLogs(filters: GetAuditLogsDto): Promise<PaginatedAuditLogs> {
    const { page = 1, limit = 20, dateFrom, dateTo, search, ...rest } = filters;
    const skip = (page - 1) * limit;

    const query = this.auditLogRepository
      .createQueryBuilder("audit_log")
      .orderBy("audit_log.createdAt", "DESC")
      .skip(skip)
      .take(limit);

    if (search) {
      const searchTerm = `%${search}%`;
      query.andWhere(
        `(audit_log.entityType ILIKE :searchTerm
        OR audit_log.userName ILIKE :searchTerm)`,
        { searchTerm },
      );
    }

    if (rest.actionType && rest.actionType !== ("all" as any)) {
      query.andWhere("audit_log.actionType = :actionType", {
        actionType: rest.actionType,
      });
    }

    if (rest.entityType) {
      query.andWhere("audit_log.entityType ILIKE :entityType", {
        entityType: `%${rest.entityType}%`,
      });
    }

    if (rest.role) {
      query.andWhere("audit_log.role = :role", { role: rest.role });
    }

    if (rest.entityId) {
      query.andWhere("audit_log.entityId = :entityId", {
        entityId: rest.entityId,
      });
    }

    if (rest.userId) {
      query.andWhere("audit_log.userId = :userId", { userId: rest.userId });
    }

    if (dateFrom) {
      query.andWhere("audit_log.createdAt >= :dateFrom", {
        dateFrom: new Date(dateFrom),
      });
    }

    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      query.andWhere("audit_log.createdAt <= :dateTo", { dateTo: end });
    }

    const [data, total] = await query.getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getById(id: string): Promise<AuditLog> {
    const log = await this.auditLogRepository.findOne({ where: { id } });
    if (!log) throw new Error(`Audit log ${id} not found`);
    return log;
  }

  async getStats(): Promise<{
    total: number;
    byAction: Record<string, number>;
    byEntity: Record<string, number>;
    recentCount: number;
  }> {
    const total = await this.auditLogRepository.count();

    const byActionRaw = await this.auditLogRepository
      .createQueryBuilder("a")
      .select("a.actionType", "action")
      .addSelect("COUNT(*)", "count")
      .groupBy("a.actionType")
      .getRawMany();

    const byEntityRaw = await this.auditLogRepository
      .createQueryBuilder("a")
      .select("a.entityType", "entity")
      .addSelect("COUNT(*)", "count")
      .groupBy("a.entityType")
      .getRawMany();

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCount = await this.auditLogRepository
      .createQueryBuilder("a")
      .where("a.createdAt >= :since", { since: since24h })
      .getCount();

    return {
      total,
      byAction: Object.fromEntries(
        byActionRaw.map((r) => [r.action, Number(r.count)]),
      ),
      byEntity: Object.fromEntries(
        byEntityRaw.map((r) => [r.entity, Number(r.count)]),
      ),
      recentCount,
    };
  }
}