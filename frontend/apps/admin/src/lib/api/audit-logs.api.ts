// lib/api/audit-log.api.ts

import { apiClient } from "./client";
import type {
  AuditLog,
  AuditLogFilters,
  AuditLogStats,
  PaginatedAuditLogs,
} from "@/app/types/audit-log";

const BASE = "/audit-logs";

export const auditLogApi = {
  /**
   * GET /audit-logs
   * Fetch paginated, filtered audit logs.
   */
  getLogs: (filters: AuditLogFilters = {}): Promise<PaginatedAuditLogs> => {
    // Strip out undefined and empty string values before sending
    const params = Object.fromEntries(
      (Object.entries(filters) as [string, any][]).filter(
        ([, v]) => v !== undefined && v !== "",
      ),
    );
    return apiClient
      .get<PaginatedAuditLogs>(BASE, { params })
      .then((res) => res.data);
  },

  /**
   * GET /audit-logs/stats
   * Aggregated counts: total, by action, by entity, last 24h.
   */
  getStats: (): Promise<AuditLogStats> =>
    apiClient
      .get<AuditLogStats>(`${BASE}/stats`)
      .then((res) => res.data),

  /**
   * GET /audit-logs/:id
   * Fetch a single audit log entry by ID.
   */
  getById: (id: string): Promise<AuditLog> =>
    apiClient
      .get<AuditLog>(`${BASE}/${id}`)
      .then((res) => res.data),
};