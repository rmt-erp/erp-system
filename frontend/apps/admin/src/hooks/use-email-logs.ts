// hooks/use-email-logs.ts
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { emailLogApi } from "../lib/api/emailApi";
import type { EmailLogFilters } from "@/app/types/email";

export function useEmailLogs(filters: EmailLogFilters) {
  return useQuery({
    queryKey: ["email-logs", filters],
    queryFn: () => emailLogApi.list(filters),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useEmailLogStats() {
  return useQuery({
    queryKey: ["email-logs-stats"],
    queryFn: emailLogApi.stats,
    staleTime: 30_000,
  });
}