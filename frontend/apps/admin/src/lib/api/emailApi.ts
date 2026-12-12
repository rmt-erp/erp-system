// lib/api/emailApi.ts
import { apiClient } from "./client";
import type {
  EmailTemplate,
  CreateEmailTemplateInput,
  UpdateEmailTemplateInput,
  EmailLog,
  EmailLogAttachment,
  EmailLogFilters,
  PaginatedEmailLogs,
  EmailLogStats,
} from "@/app/types/email";

const TEMPLATES_BASE = "/email-templates";
const LOGS_BASE = "/email-logs";

export const emailTemplateApi = {
  list: (category?: string): Promise<EmailTemplate[]> =>
    apiClient
      .get<EmailTemplate[]>(TEMPLATES_BASE, { params: category ? { category } : undefined })
      .then((r) => r.data),

  get: (id: string): Promise<EmailTemplate> =>
    apiClient.get<EmailTemplate>(`${TEMPLATES_BASE}/${id}`).then((r) => r.data),

  create: (input: CreateEmailTemplateInput): Promise<EmailTemplate> =>
    apiClient.post<EmailTemplate>(TEMPLATES_BASE, input).then((r) => r.data),

  update: (id: string, input: UpdateEmailTemplateInput): Promise<EmailTemplate> =>
    apiClient.patch<EmailTemplate>(`${TEMPLATES_BASE}/${id}`, input).then((r) => r.data),

  remove: (id: string): Promise<{ success: true }> =>
    apiClient.delete(`${TEMPLATES_BASE}/${id}`).then((r) => r.data),
};

export const emailLogApi = {
  list: (filters: EmailLogFilters = {}): Promise<PaginatedEmailLogs> => {
    const params = Object.fromEntries(
      (Object.entries(filters) as [string, any][]).filter(([, v]) => v !== undefined && v !== ""),
    );
    return apiClient.get<PaginatedEmailLogs>(LOGS_BASE, { params }).then((r) => r.data);
  },

  stats: (): Promise<EmailLogStats> =>
    apiClient.get<EmailLogStats>(`${LOGS_BASE}/stats`).then((r) => r.data),

  get: (id: string): Promise<EmailLog> =>
    apiClient.get<EmailLog>(`${LOGS_BASE}/${id}`).then((r) => r.data),

  /** The stored bytes of one attachment (sent with the auth header, so it can't be a plain link). */
  downloadAttachment: (logId: string, attachmentId: string): Promise<Blob> =>
    apiClient
      .get(`${LOGS_BASE}/${logId}/attachments/${attachmentId}`, { responseType: "blob" })
      .then((r) => r.data as Blob),

  /** Deletes one attachment from the log. Returns the log with its remaining attachments. */
  deleteAttachment: (logId: string, attachmentId: string): Promise<EmailLog & { attachments: EmailLogAttachment[] }> =>
    apiClient.delete(`${LOGS_BASE}/${logId}/attachments/${attachmentId}`).then((r) => r.data),
};