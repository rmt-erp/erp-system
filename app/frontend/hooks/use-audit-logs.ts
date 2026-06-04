// hooks/use-audit-logs.ts
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { auditLogApi } from "../lib/api/audit-logs.api";
import type { AuditLogFilters } from "@/app/types/audit-log";

export function useAuditLogs(filters: AuditLogFilters) {
  return useQuery({
    queryKey: ["audit-logs", filters],
    queryFn: () => auditLogApi.getLogs(filters),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useAuditStats() {
  return useQuery({
    queryKey: ["audit-logs-stats"],
    queryFn: auditLogApi.getStats,
    staleTime: 60_000,
  });
}
