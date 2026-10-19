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

/** B2B agent vs B2C customer/lead — see EmailLog entity doc comment on the backend. */
export type EmailRecipientType = "b2c_customer" | "b2b_agent" | "other";

export const RECIPIENT_TYPE_META: Record<EmailRecipientType, { label: string; text: string; bg: string; border: string }> = {
  b2b_agent: { label: "B2B · Agent", text: "text-violet-700", bg: "bg-violet-50", border: "border-violet-200" },
  b2c_customer: { label: "B2C · Customer", text: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
  other: { label: "Other", text: "text-slate-600", bg: "bg-slate-100", border: "border-slate-200" },
};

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
  // ── Recipient party (Phase 3) ─────────────────────────────────────────────
  recipientType: EmailRecipientType;
  recipientName: string | null;
  customerId: string | null;
  leadId: string | null;
  agentId: string | null;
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
  recipientType?: EmailRecipientType | "";
  customerId?: string;
  leadId?: string;
  agentId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface EmailLogStats {
  total: number;
  sent: number;
  failed: number;
  b2bAgent: number;
  b2cCustomer: number;
  other: number;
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
  /** Delivery-only — not stored on the email log/CRM trail like `to`/`cc`. See ItineraryService#sendPlanEmail. */
  bcc?: string[];
  replyTo?: string;
  subject: string;
  bodyHtml: string;
  templateId?: string;
  /** Which detail level of the itinerary PDF to attach — defaults to "short" server-side if omitted. See SendEmailModal's PDF version toggle. */
  pdfDetailLevel?: "full" | "short";
  /** Add the sender's saved email signature image (Profile → Email Signature) at the end of the email. */
  includeSignature?: boolean;
}