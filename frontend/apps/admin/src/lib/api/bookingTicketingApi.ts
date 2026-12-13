import { apiClient } from './client';

/**
 * Ticketing workflow — per-airline-line PNR, ACTUAL fare and ticketing time limit, plus the airline
 * email for STOL / International sectors. Mirrors
 * backend/.../bookings/services/booking-ticketing.service.ts.
 *
 * The actual fare is typed in by Ticketing and is deliberately NOT linked to the costing portal.
 */

export type TicketingSectorClass = 'stol' | 'international' | 'other';
export type TicketingStatus = 'not_started' | 'pnr_added' | 'emailed' | 'ticketed';

export const SECTOR_CLASS_LABEL: Record<TicketingSectorClass, string> = {
  stol: 'STOL',
  international: 'International',
  other: 'Other',
};

export const SECTOR_CLASS_CHIP: Record<TicketingSectorClass, string> = {
  stol: 'border-orange-200 bg-orange-50 text-orange-700',
  international: 'border-sky-200 bg-sky-50 text-sky-700',
  other: 'border-slate-200 bg-slate-50 text-slate-600',
};

export const TICKETING_STATUS_LABEL: Record<TicketingStatus, string> = {
  not_started: 'Not started',
  pnr_added: 'PNR added',
  emailed: 'Airline emailed',
  ticketed: 'Ticketed',
};

export const TICKETING_STATUS_CHIP: Record<TicketingStatus, string> = {
  not_started: 'border-slate-200 bg-slate-50 text-slate-600',
  pnr_added: 'border-amber-200 bg-amber-50 text-amber-700',
  emailed: 'border-sky-200 bg-sky-50 text-sky-700',
  ticketed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

/**
 * Flight statuses (the Itinerary table's Flight "Booking Status") that stop the ticketing time-limit timer.
 * Mirrors TTL_STOPPING_FLIGHT_STATUSES in the backend's booking-ticketing.service.ts.
 */
export const TTL_STOPPING_FLIGHT_STATUSES = ['confirmed', 'issued'] as const;

/**
 * Is this flight's time-limit timer stopped? True once the flight is Confirmed / Issued in the Itinerary table (or, on
 * older records, was marked ticketed by hand). Uses the server's `ttlStopped` when present so an older API response
 * still works.
 */
export const isTtlStopped = (line: Pick<TicketingLine, 'ticketedAt' | 'flightStatus' | 'ttlStopped'>): boolean =>
  line.ttlStopped ?? (!!line.ticketedAt || (!!line.flightStatus && (TTL_STOPPING_FLIGHT_STATUSES as readonly string[]).includes(line.flightStatus)));

/** The reminder goes out this many days before the ticketing time limit (server-side cron, 08:00 Kathmandu). */
export const TTL_REMINDER_DAYS = 5;

/** One uploaded ticket file of a flight line. */
export interface TicketFile {
  id: string;
  name: string;
  mime: string;
  /** Bytes. */
  size: number | null;
  /** ISO date-time. */
  uploadedAt: string | null;
  uploadedByName: string | null;
}

export interface TicketingLine {
  /** "<dayNumber>:<index within that day's airline selections>" — same key the dashboard uses. */
  lineKey: string;
  dayNumber: number;
  airlineId: string | null;
  airlineName: string;
  sectorName: string | null;
  flightNumber: string | null;
  travelDate: string | null;
  itineraryTitle: string | null;
  sectorClass: TicketingSectorClass;
  sectorClassOverridden: boolean;
  /** STOL + International sectors are emailed to the airline. */
  requiresEmail: boolean;
  pnr: string | null;
  actualFare: number | null;
  fareCurrency: string;
  /** ISO date-time. */
  ticketingTimeLimit: string | null;
  /** Negative = overdue. */
  daysToTtl: number | null;
  ttlReminderSentAt: string | null;
  emailSentAt: string | null;
  emailSentByName: string | null;
  ticketedAt: string | null;
  notes: string | null;
  status: TicketingStatus;
  updatedByName: string | null;
  updatedAt: string | null;
  /** True once at least one issued ticket file has been uploaded for this line. */
  hasTicket: boolean;
  /** Every uploaded ticket of this line, oldest first. Optional so an older API response still type-checks. */
  ticketFiles?: TicketFile[];
  /** Latest file's details (legacy single-file fields). */
  ticketFileName: string | null;
  /** Bytes. */
  ticketFileSize: number | null;
  /** ISO date-time. */
  ticketUploadedAt: string | null;
  ticketUploadedByName: string | null;
  /**
   * The flight's booking status as set in the Itinerary table's Flight column (confirmed / issued / cancelled /
   * wait_listed / not_available / pending). null when none is set. Optional so an older API response still type-checks.
   */
  flightStatus?: string | null;
  /**
   * The time-limit timer is stopped: the flight is Confirmed / Issued in the Itinerary table (or was marked ticketed
   * by hand on an older record). Optional so an older API response still type-checks — use `isTtlStopped(line)`.
   */
  ttlStopped?: boolean;
  /**
   * Arrival / Departure details typed in by the SALES department (flight number + 24-hour "HH:mm" time).
   * Optional so an older API response without them still type-checks.
   */
  arrivalFlightNumber?: string | null;
  arrivalTime?: string | null;
  departureFlightNumber?: string | null;
  departureTime?: string | null;
  /** RMT price of this airline sector — reference only, never stored. Null when the fare has none. */
  rmt?: { amount: number; rawAmount: number; currency: 'NPR' | 'USD' } | null;
  /** Why there is no RMT price. */
  rmtNote?: string | null;
  /** Partner group of the airline (null for International / Charter). */
  partnerGroupName?: string | null;
  /** local | foreigner | international | charter. */
  airlineType?: string | null;
}

/** The issued ticket file: PDF or image, up to 10 MB. Mirrors the server's rule. */
export const TICKET_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
export const TICKET_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** Most files accepted in one upload / held by one flight (mirrors the server). */
export const TICKET_MAX_FILES_PER_UPLOAD = 10;
export const TICKET_MAX_FILES_PER_LINE = 20;
export const TICKET_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export interface TicketingListResponse {
  canEdit: boolean;
  lines: TicketingLine[];
}

export interface SaveTicketingLinePayload {
  pnr?: string | null;
  actualFare?: number | null;
  fareCurrency?: string;
  /** ISO date-time. */
  ticketingTimeLimit?: string | null;
  sectorClass?: TicketingSectorClass;
  ticketed?: boolean;
  notes?: string | null;
}

/**
 * Arrival / Departure of one flight line — Sales department only. Send only the fields you want to change;
 * null clears a field. Times are 24-hour "HH:mm".
 */
export interface SaveSalesFlightInfoPayload {
  arrivalFlightNumber?: string | null;
  arrivalTime?: string | null;
  departureFlightNumber?: string | null;
  departureTime?: string | null;
}

export interface TicketingEmailCompose {
  bookingNumber: string;
  airline: { id: string; name: string; contactPerson: string | null };
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyHtml: string;
  templateName: string;
  lineKeys: string[];
  sectors: { lineKey: string; sectorName: string | null; sectorClass: TicketingSectorClass; travelDate: string | null; emailSentAt: string | null }[];
  /** Lines still missing PNR / Actual fare / Ticketing time limit — sending is blocked until filled in. */
  missing: { lineKey: string; sector: string; fields: string[] }[];
  alreadySent: { lineKey: string; sentAt: string | null }[];
}

export interface SendTicketingEmailPayload {
  lineKeys: string[];
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyHtml: string;
  /** Add the sender's saved email signature image (Profile → Email Signature) at the end of the email. */
  includeSignature?: boolean;
}

export interface TicketingBookingSummary {
  bookingId: string;
  totalLines: number;
  emailLines: number;
  emailsSent: number;
  withPnr: number;
  ticketed: number;
  nextTtl: string | null;
  nextTtlDays: number | null;
  overdue: boolean;
  status: TicketingStatus;
}

/** A ticket whose time limit is overdue or close (dashboard panel). */
export interface TicketingTtlDueItem {
  bookingId: string;
  bookingNumber: string;
  customerName: string | null;
  lineKey: string;
  airlineName: string;
  sectorName: string | null;
  flightNumber: string | null;
  travelDate: string | null;
  pnr: string | null;
  ticketingTimeLimit: string;
  daysToTtl: number;
  overdue: boolean;
  /** Inside the 5-day reminder window. */
  reminderDue: boolean;
  reminderSentAt: string | null;
  emailSentAt: string | null;
}

/** Per-line state shown as columns on the Ticketing dashboard (actual fare is never included). */
export interface TicketingLineState {
  bookingId: string;
  lineKey: string;
  sectorClass: TicketingSectorClass;
  requiresEmail: boolean;
  pnr: string | null;
  ticketingTimeLimit: string | null;
  daysToTtl: number | null;
  emailSentAt: string | null;
  ticketedAt: string | null;
  status: TicketingStatus;
  /** The flight's booking status from the Itinerary table's Flight column (null when none is set). */
  flightStatus?: string | null;
  /** The time-limit timer is stopped (flight Confirmed / Issued, or marked ticketed by hand). */
  ttlStopped?: boolean;
}

const base = (bookingId: string) => `/bookings/${bookingId}/ticketing`;

export const bookingTicketingApi = {
  list: (bookingId: string) => apiClient.get<TicketingListResponse>(base(bookingId)).then((r) => r.data),

  save: (bookingId: string, lineKey: string, payload: SaveTicketingLinePayload) =>
    apiClient.put<TicketingLine>(`${base(bookingId)}/${encodeURIComponent(lineKey)}`, payload).then((r) => r.data),

  /** Sales department only — save the Arrival / Departure flight number and time of one flight line. */
  saveSalesInfo: (bookingId: string, lineKey: string, payload: SaveSalesFlightInfoPayload) =>
    apiClient.put<TicketingLine>(`${base(bookingId)}/${encodeURIComponent(lineKey)}/sales-info`, payload).then((r) => r.data),

  compose: (bookingId: string, lineKeys: string[]) =>
    apiClient
      .get<TicketingEmailCompose>(`${base(bookingId)}/emails/compose`, { params: { lineKeys: lineKeys.join(',') } })
      .then((r) => r.data),

  /** Ticketing / Admin — upload one or more issued tickets to one flight line (added to those already there). */
  uploadTickets: (bookingId: string, lineKey: string, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return apiClient
      .post<TicketingLine>(`${base(bookingId)}/${encodeURIComponent(lineKey)}/ticket`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120_000,
      })
      .then((r) => r.data);
  },

  /** Ticketing / Admin — remove ONE uploaded ticket of one flight line. */
  removeTicket: (bookingId: string, lineKey: string, fileId: string) =>
    apiClient.delete<TicketingLine>(`${base(bookingId)}/${encodeURIComponent(lineKey)}/ticket/${fileId}`).then((r) => r.data),

  /**
   * Anyone who can open the booking — fetch ONE issued ticket as a Blob.
   * Fetched through apiClient (not a bare <a href>) so the Bearer token is attached; see
   * bookingApi.downloadPdf for the same reasoning.
   */
  fetchTicketBlob: async (bookingId: string, lineKey: string, fileId: string): Promise<Blob> => {
    try {
      const response = await apiClient.get(`${base(bookingId)}/${encodeURIComponent(lineKey)}/ticket/${fileId}`, {
        responseType: 'blob',
        timeout: 120_000,
      });
      return response.data as Blob;
    } catch (e: any) {
      // The error body of a blob request is unreadable, so map the one case worth explaining.
      if (/\b404\b/.test(String(e?.message ?? ''))) {
        throw new Error('The ticket file is not available. Ask Ticketing to upload it again.');
      }
      throw e;
    }
  },

  /** Save ONE ticket to the user's computer. */
  downloadTicket: async (bookingId: string, lineKey: string, fileId: string, filename?: string): Promise<void> => {
    const blob = await bookingTicketingApi.fetchTicketBlob(bookingId, lineKey, fileId);
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || 'ticket';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },

  send: (bookingId: string, payload: SendTicketingEmailPayload) =>
    apiClient
      .post<{ sentTo: string[]; lineKeys: string[]; sentAt: string }>(`${base(bookingId)}/emails/send`, payload)
      .then((r) => r.data),

  /** Progress per booking — used by All Bookings. */
  summary: (bookingIds: string[]) =>
    bookingIds.length === 0
      ? Promise.resolve<TicketingBookingSummary[]>([])
      : apiClient
          .get<TicketingBookingSummary[]>('/booking-ticketing/summary', { params: { bookingIds: bookingIds.join(',') } })
          .then((r) => r.data),

  /** PNR / time limit / email state of every flight line of these bookings — Ticketing dashboard columns. */
  lines: (bookingIds: string[]) =>
    bookingIds.length === 0
      ? Promise.resolve<TicketingLineState[]>([])
      : apiClient
          .get<TicketingLineState[]>('/booking-ticketing/lines', { params: { bookingIds: bookingIds.join(',') } })
          .then((r) => r.data),

  /** Tickets with an overdue / close time limit — Ticketing dashboard. */
  ttlDue: () => apiClient.get<TicketingTtlDueItem[]>('/booking-ticketing/ttl-due').then((r) => r.data),
};