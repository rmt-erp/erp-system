import { apiClient } from './client';

/**
 * Per-booking vendor emails (Reservation workflow) — one email goes to ONE vendor about ONE
 * booking (QT number). Mirrors backend/.../bookings/services/booking-vendor-email.service.ts.
 */

export type VendorEmailKind = 'preliminary' | 'amendment' | 'final';
export type VendorEmailSection = 'stay' | 'transport' | 'flight' | 'suppliers';

export const VENDOR_EMAIL_KIND_LABEL: Record<VendorEmailKind, string> = {
  preliminary: 'Preliminary booking',
  amendment: 'Amendment',
  final: 'Final booking',
};

export const VENDOR_EMAIL_KIND_HINT: Record<VendorEmailKind, string> = {
  preliminary: 'Ask the vendor to hold / confirm the services. Sets Sales’ request to On going.',
  amendment: 'Tell the vendor something changed after the preliminary email.',
  final: 'Confirm the booking (about 15 days before arrival). Hotel and transport vouchers are attached automatically.',
};

export const VENDOR_EMAIL_SECTION_LABEL: Record<VendorEmailSection, string> = {
  stay: 'Stay',
  transport: 'Transport',
  flight: 'Flight',
  suppliers: 'Activity suppliers',
};

/** Email Templates categories used by the three vendor emails (Itinerary → Email Templates). */
export const VENDOR_EMAIL_CATEGORY: Record<VendorEmailKind, string> = {
  preliminary: 'vendor_preliminary',
  amendment: 'vendor_amendment',
  final: 'vendor_final',
};

export interface VendorEmailSentInfo {
  sentAt: string;
  sentByName: string | null;
  /** How many times this kind has been sent to the vendor for this booking. */
  count: number;
}

export interface VendorEmailVendorRow {
  vendorId: string;
  vendorName: string;
  email: string | null;
  salesEmail: string | null;
  contactPerson: string | null;
  phone: string | null;
  lineCount: number;
  dayNumbers: number[];
  itineraryIds: string[];
  itineraryTitles: string[];
  /** Earliest service date of this vendor on the booking (yyyy-MM-dd). */
  firstServiceDate: string | null;
  /** yyyy-MM-dd — the final booking email is due 15 days before the first service. */
  finalDueDate: string | null;
  /** Days from today until the first service (negative = already started). */
  daysToService: number | null;
  sent: Partial<Record<VendorEmailKind, VendorEmailSentInfo>>;
  /**
   * The vendor's invoice is approved, so its services are blocked and no Amendment email can be
   * sent (Admin and Super Admin are never blocked). Preliminary and final emails still go out.
   */
  serviceBlocked?: boolean;
  /**
   * Transport only. "service" = a transport service of the itinerary ("Which transport?"); "vehicle" = a vendor picked
   * only in the itinerary table's Vehicle Number column ("Which vendor?").
   */
  group?: "service" | "vehicle";
  /**
   * Transport only. The vehicle numbers selected on the itinerary table for this vendor, one entry per service date:
   * `numbers` = selected vehicle numbers, `booked` = vehicle type(s) booked when no number is selected yet.
   */
  vehicleDays?: { date: string | null; dayNumber: number; numbers: string[]; booked: string[] }[];
}

/** A vendor that is due its final booking email + vouchers (15 days before the first service). */
export interface FinalEmailDueItem {
  bookingId: string;
  bookingNumber: string;
  customerName: string | null;
  section: VendorEmailSection;
  vendorId: string;
  vendorName: string;
  itineraryIds: string[];
  itineraryTitles: string[];
  firstServiceDate: string;
  finalDueDate: string;
  daysToService: number;
  /** True from 7 days before the first service. */
  urgent: boolean;
  preliminarySentAt: string;
  /** What the vendor answered on the Sales request, if recorded. */
  vendorAnswer: 'confirmed' | 'waitlisted' | null;
}

export interface VendorEmailVendorsResponse {
  /** False when the signed-in user's department may not email vendors of this section. */
  canSend: boolean;
  vendors: VendorEmailVendorRow[];
}

export interface VendorEmailComposeParams {
  kind: VendorEmailKind;
  section: VendorEmailSection;
  vendorId: string;
  itineraryId?: string;
  /** Transport only: one vehicle number — the email then covers every transport item (all dates) carrying that number. */
  vehicleNumber?: string;
  templateId?: string;
}

/** Stay (hotel) final email: what the Service Order Voucher is pre-filled with — every value is plain text the sender can edit. */
export interface VoucherNightRow {
  name: string;
  checkIn: string;
  checkOut: string;
  nights: string;
  roomType: string;
}

export interface VendorEmailVoucherPrefill {
  preNightRows?: VoucherNightRow[];
  postNightRows?: VoucherNightRow[];
  variant?: "service";
  serviceRequired?: string;
  dateOfService?: string;
  /** Our Reference Number — the QT reference. */
  referenceNumber: string;
  /** Trip Code / Group Name. */
  tripCode: string;
  /** Name of the Service Provider — the booking's agent. */
  serviceProvider: string;
  /** Name of the TL — '' when the booking has none. */
  tourLeader: string;
  totalPax: string;
  /** Total rooms of this hotel. */
  roomRequired: string;
  roomType: string;
  /** Room category / room inventory the rooms come from. */
  roomPlan: string;
  /** Up to two visits (dd Mon yyyy) — '' when unknown. */
  visits: { checkIn: string; checkOut: string }[];
  /** The hotel package(s), exactly like the email's "Services:" block. */
  remarks: string;
  /** The agent's invoicing company — used to pre-select the voucher design. */
  agentCompany: string;
}

export interface VendorEmailCompose {
  kind: VendorEmailKind;
  section: VendorEmailSection;
  bookingNumber: string;
  vendor: { id: string; name: string; contactPerson: string | null };
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyHtml: string;
  templateId: string | null;
  templateName: string;
  /** First entry (id null) is the built-in standard text; the rest are saved templates of this kind. */
  templates: { id: string | null; name: string; isDefault: boolean }[];
  serviceCount: number;
  dayNumbers: number[];
  itineraryTitles: string[];
  vouchers: {
    /** True for hotels (stay) and transport — flights and activity suppliers have no voucher. */
    supported: boolean;
    existing: { id: string; voucherNumber: string; dayNumber: number | null }[];
  };
  /** Stay (hotel) emails only — pre-fill of the Service Order Voucher; null for other sections. */
  voucherPrefill?: VendorEmailVoucherPrefill | null;
  /** The latest email already sent to this vendor on this booking — this one joins its thread (null = first email). */
  replyTo: { sentAt: string; subject: string } | null;
  previous: { kind: VendorEmailKind; sentAt: string; sentByName: string | null }[];
}

export interface SendVendorEmailPayload {
  kind: VendorEmailKind;
  section: VendorEmailSection;
  vendorId: string;
  itineraryId?: string;
  /** Transport only: one vehicle number — the email covers every transport item (all dates) carrying that number. */
  vehicleNumber?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyHtml: string;
  templateId?: string;
  attachVouchers?: boolean;
  /** Final hotel email: the Rooming List (.xlsx) built from the booking page's Guest Lists, base64-encoded. */
  extraAttachments?: { filename: string; contentBase64: string }[];
  /** Add the sender's saved email signature image (Profile → Email Signature) at the end of the email. */
  includeSignature?: boolean;
}

export interface SendVendorEmailResult {
  id: string;
  sentTo: string[];
  attachments: string[];
  voucherNumbers: string[];
  requestsMovedToOngoing: number;
}

export interface BookingVendorEmailRecord {
  id: string;
  bookingId: string;
  section: VendorEmailSection;
  kind: VendorEmailKind;
  vendorId: string | null;
  vendorName: string;
  itineraryIds: string[];
  dayNumbers: number[];
  toEmails: string[];
  ccEmails: string[];
  subject: string;
  voucherIds: string[];
  status: 'sent' | 'failed';
  errorMessage: string | null;
  sentByName: string | null;
  sentAt: string;
}

const base = (bookingId: string) => `/bookings/${bookingId}/vendor-emails`;

/** The final booking email goes out this many days before a vendor's first service. */
export const FINAL_EMAIL_LEAD_DAYS = 15;

/** Sending can take well over the apiClient's 30s default (voucher PDF rendering + SMTP) — see `send` below. */
export const VENDOR_EMAIL_SEND_TIMEOUT_MS = 180_000;

/** The booking's tour leader: the guide chosen for the leader role on the Itinerary table, and their phone number. */
export interface BookingTourLeader {
  name: string;
  contact: string;
}

export const bookingVendorEmailApi = {
  /** Vendors across all bookings that are due their final booking email (for the signed-in user's department). */
  finalDue: () => apiClient.get<FinalEmailDueItem[]>('/vendor-email-reminders/due').then((r) => r.data),

  history: (bookingId: string) =>
    apiClient.get<BookingVendorEmailRecord[]>(base(bookingId)).then((r) => r.data),

  vendors: (bookingId: string, section: VendorEmailSection) =>
    apiClient
      .get<VendorEmailVendorsResponse>(`${base(bookingId)}/vendors`, { params: { section } })
      .then((r) => r.data),

  /** The booking's tour leader — name and phone ('' while nobody is chosen). Used on the Rooming List / Guest Activity List. */
  tourLeader: (bookingId: string) =>
    apiClient.get<BookingTourLeader>(`${base(bookingId)}/tour-leader`).then((r) => r.data),

  compose: (bookingId: string, params: VendorEmailComposeParams) =>
    apiClient.get<VendorEmailCompose>(`${base(bookingId)}/compose`, { params }).then((r) => r.data),

  /**
   * Sending is slow by nature, well past the apiClient default of 30s: on a final booking email the
   * backend first renders every voucher PDF through Puppeteer (a fresh headless Chromium per voucher),
   * then delivers through Gmail/SMTP with those PDFs attached, then updates tasks. Without this
   * override axios aborts with ECONNABORTED ("timeout of 30000ms exceeded") while the backend is
   * still working — the email DOES go out, but the UI reports a failure. Scoped to this one request.
   */
  send: (bookingId: string, payload: SendVendorEmailPayload) =>
    apiClient
      .post<SendVendorEmailResult>(`${base(bookingId)}/send`, payload, { timeout: VENDOR_EMAIL_SEND_TIMEOUT_MS })
      .then((r) => r.data),
};