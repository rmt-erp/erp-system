import { AuditLogService } from "./audit-log.service";
import { CreateAuditLogDto, GetAuditLogsDto } from "./audit-log.dto";
export declare class AuditLogController {
    private readonly auditLogService;
    constructor(auditLogService: AuditLogService);
    createLog(logData: CreateAuditLogDto): Promise<import("./audit-log.entity").AuditLog>;
    getLogs(filters: GetAuditLogsDto): Promise<import("./audit-log.service").PaginatedAuditLogs>;
    getStats(): Promise<{
        total: number;
        byAction: Record<string, number>;
        byEntity: Record<string, number>;
        recentCount: number;
    }>;
}
//# sourceMappingURL=audit-log.controller.d.ts.map