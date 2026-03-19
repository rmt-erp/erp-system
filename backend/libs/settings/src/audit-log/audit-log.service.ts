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
    const { page = 1, limit = 20, dateFrom, dateTo, ...rest } = filters;
    const skip = (page - 1) * limit;

    const query = this.auditLogRepository
      .createQueryBuilder("audit_log")
      .orderBy("audit_log.createdAt", "DESC")
      .skip(skip)
      .take(limit);

    // Global search — matches any of entityType, entityId, userName
    if (rest.search) {
      query.andWhere(
        `(
          audit_log.entityType ILIKE :search OR
          audit_log.entityId   ILIKE :search OR
          audit_log.userName   ILIKE :search OR
          audit_log.userId     ILIKE :search
        )`,
        { search: `%${rest.search}%` },
      );
    }

    // Exact enum match — no partial needed
    if (rest.actionType) {
      query.andWhere("audit_log.actionType = :actionType", {
        actionType: rest.actionType,
      });
    }

    // Partial case-insensitive match on entityType
    if (rest.entityType) {
      query.andWhere("audit_log.entityType ILIKE :entityType", {
        entityType: `%${rest.entityType}%`,
      });
    }

    // Partial case-insensitive match on entityId
    if (rest.entityId) {
      query.andWhere("audit_log.entityId ILIKE :entityId", {
        entityId: `%${rest.entityId}%`,
      });
    }

    // Partial match on userId OR userName so searching a name works too
    if (rest.userId) {
      query.andWhere(
        "(audit_log.userId ILIKE :userSearch OR audit_log.userName ILIKE :userSearch)",
        { userSearch: `%${rest.userId}%` },
      );
    }

    if (dateFrom) {
      query.andWhere("audit_log.createdAt >= :dateFrom", {
        dateFrom: new Date(dateFrom),
      });
    }

    if (dateTo) {
      // Include the full dateTo day by pushing to end of that day
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      query.andWhere("audit_log.createdAt <= :dateTo", {
        dateTo: end,
      });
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
