export declare enum AuditActionType {
    CREATE = "CREATE",
    UPDATE = "UPDATE",
    DELETE = "DELETE",
    EXPORT = "EXPORT",
    APPROVE = "APPROVE",
    REJECT = "REJECT"
}
export declare class AuditLog {
    id: string;
    userId: string;
    userName: string;
    role: string;
    actionType: AuditActionType;
    entityType: string;
    entityId: string;
    beforeState: Record<string, any> | null;
    afterState: Record<string, any> | null;
    metadata: Record<string, any> | null;
    createdAt: Date;
}
//# sourceMappingURL=audit-log.entity.d.ts.map