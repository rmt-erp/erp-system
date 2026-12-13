// hooks/use-email-logs.ts
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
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

/** Deletes one stored attachment from an email log, then refreshes the logs. */
export function useDeleteEmailLogAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ logId, attachmentId }: { logId: string; attachmentId: string }) =>
      emailLogApi.deleteAttachment(logId, attachmentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["email-logs"] });
      toast.success("Attachment deleted from the log");
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? e?.message ?? "Could not delete the attachment"),
  });
}
