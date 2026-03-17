// ─── types/audit-log.ts ───────────────────────────────────────────────────────

export enum AuditActionType {
  CREATE = "CREATE",
  UPDATE = "UPDATE",
  DELETE = "DELETE",
  EXPORT = "EXPORT",
  APPROVE = "APPROVE",
  REJECT = "REJECT",
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string | null;
  actionType: AuditActionType;
  entityType: string;
  entityId: string | null;
  beforeState: Record<string, any> | null;
  afterState: Record<string, any> | null;
  metadata: Record<string, any> | null;
  createdAt: string;
}

export interface PaginatedAuditLogs {
  data: AuditLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuditLogStats {
  total: number;
  byAction: Record<string, number>;
  byEntity: Record<string, number>;
  recentCount: number;
}

export interface AuditLogFilters {
  actionType?: AuditActionType | "";
  entityType?: string;
  entityId?: string;
  userId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
  search?: string;
}


