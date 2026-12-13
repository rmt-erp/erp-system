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

/**
 * Which part of the business sent an email — the "department" filter on the Email Logs page.
 * Keep in sync with EMAIL_LOG_DEPARTMENTS in the backend's email-log.entity.ts.
 */
export type EmailDepartment =
  | "stay"
  | "transport"
  | "flight"
  | "guide"
  | "suppliers"
  | "itinerary"
  | "agent"
  | "customer"
  | "vendor"
  | "other";

export const EMAIL_DEPARTMENT_META: Record<EmailDepartment, { label: string; chip: string }> = {
  stay: { label: "Reservation (Stay)", chip: "bg-violet-100 text-violet-700 border-violet-200" },
  transport: { label: "Transport", chip: "bg-sky-100 text-sky-700 border-sky-200" },
  flight: { label: "Flight / Ticketing", chip: "bg-amber-100 text-amber-800 border-amber-200" },
  guide: { label: "Guide", chip: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  suppliers: { label: "Activity Suppliers", chip: "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200" },
  itinerary: { label: "Itinerary", chip: "bg-indigo-100 text-indigo-700 border-indigo-200" },
  agent: { label: "Agent", chip: "bg-rose-100 text-rose-700 border-rose-200" },
  customer: { label: "Customer", chip: "bg-teal-100 text-teal-700 border-teal-200" },
  vendor: { label: "Vendor", chip: "bg-orange-100 text-orange-700 border-orange-200" },
  other: { label: "Other", chip: "bg-slate-100 text-slate-600 border-slate-200" },
};

/** Order the department filter chips are shown in. */
export const EMAIL_DEPARTMENT_ORDER: EmailDepartment[] = [
  "stay", "transport", "flight", "guide", "suppliers", "itinerary", "agent", "customer", "vendor", "other",
];

/** Metadata for a department key, tolerating a value this build does not know yet. */
export function emailDepartmentMeta(key: string | null | undefined) {
  return EMAIL_DEPARTMENT_META[(key ?? "other") as EmailDepartment] ?? EMAIL_DEPARTMENT_META.other;
}

/** One file that went out with an email, as the API lists it (the bytes are fetched only on download). */
export interface EmailLogAttachment {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export interface EmailLog {
  id: string;
  sourceType: string;
  /** Department the email is filed under. */
  department: EmailDepartment | string;
  /** The files that were attached — can be downloaded or deleted from the log. */
  attachments: EmailLogAttachment[];
  itineraryId: string | null;
  /** The booking the email was sent from (booking emails only). */
  bookingId?: string | null;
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
  /** Only the emails sent from this booking. */
  bookingId?: string;
  /** Department filter (reservation/stay, transport, flight, ...). */
  department?: EmailDepartment | "";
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
  /** Emails per department, for the same scope as the list (own emails, or everyone's for a Super Admin). */
  byDepartment?: Partial<Record<EmailDepartment | string, number>>;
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