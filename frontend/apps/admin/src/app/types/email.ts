// ─── types/email.ts ────────────────────────────────────────────────────────

export interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  bodyHtml: string;
  /** Visual shell (header banner, accent color, footer) applied around bodyHtml at send time. Keep in sync with EMAIL_DESIGNS in the backend's email-design.util.ts. */
  design: string;
  isDefault: boolean;
  placeholders: string[];
  createdAt: string;
  updatedAt: string;
}

export type CreateEmailTemplateInput = {
  name: string;
  category?: string;
  subject: string;
  bodyHtml: string;
  design?: string;
  isDefault?: boolean;
  placeholders?: string[];
};

export type UpdateEmailTemplateInput = Partial<CreateEmailTemplateInput>;

export enum EmailLogStatus {
  SENT = "sent",
  FAILED = "failed",
}

export interface EmailLog {
  id: string;
  sourceType: string;
  itineraryId: string | null;
  sourceTitle: string | null;
  templateId: string | null;
  templateName: string | null;
  design: string;
  to: string[];
  cc: string[];
  replyTo: string | null;
  subject: string;
  bodyHtml: string;
  attachmentFilename: string | null;
  status: EmailLogStatus;
  errorMessage: string | null;
  sentByUserId: string | null;
  sentByName: string | null;
  createdAt: string;
}

export interface PaginatedEmailLogs {
  data: EmailLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface EmailLogFilters {
  page?: number;
  limit?: number;
  status?: EmailLogStatus | "";
  search?: string;
  itineraryId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface EmailLogStats {
  total: number;
  sent: number;
  failed: number;
}

// ─── Itinerary "Send Email" compose flow ────────────────────────────────────

export interface ItineraryEmailPreview {
  to: string[];
  subject: string;
  bodyHtml: string;
  replyTo: string | null;
  attachmentFilename: string;
  templateId: string | null;
  templates: EmailTemplate[];
}

export interface SendItineraryEmailInput {
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  bodyHtml: string;
  templateId?: string;
  /** Which detail level of the itinerary PDF to attach — defaults to "short" server-side if omitted. See SendEmailModal's PDF version toggle. */
  pdfDetailLevel?: "full" | "short";
}