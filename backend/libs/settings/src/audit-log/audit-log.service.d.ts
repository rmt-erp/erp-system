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
export declare class AuditLogService {
    private readonly auditLogRepository;
    constructor(auditLogRepository: Repository<AuditLog>);
    createLog(logData: CreateAuditLogDto): Promise<AuditLog>;
    getLogs(filters: GetAuditLogsDto): Promise<PaginatedAuditLogs>;
    getById(id: string): Promise<AuditLog>;
    getStats(): Promise<{
        total: number;
        byAction: Record<string, number>;
        byEntity: Record<string, number>;
        recentCount: number;
    }>;
}
//# sourceMappingURL=audit-log.service.d.ts.map