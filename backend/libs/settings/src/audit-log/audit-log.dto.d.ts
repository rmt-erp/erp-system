import { AuditActionType } from "./audit-log.entity";
export declare class GetAuditLogsDto {
    actionType?: AuditActionType;
    entityType?: string;
    role?: string;
    entityId?: string;
    search?: string;
    userId?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
}
export declare class CreateAuditLogDto {
    userId?: string;
    userName?: string;
    role?: string;
    actionType: AuditActionType;
    entityType: string;
    entityId?: string;
    beforeState?: Record<string, any>;
    afterState?: Record<string, any>;
    metadata?: Record<string, any>;
}
//# sourceMappingURL=audit-log.dto.d.ts.map