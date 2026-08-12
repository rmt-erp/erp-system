import { apiClient } from './client';
import type { ItineraryDay } from './itineraryApi';

// ── Types ────────────────────────────────────────────────────────────────────

export interface BookingCostingLine {
  category: 'hotel' | 'transport' | 'airline' | 'guide' | 'permit' | 'activity' | 'custom';
  dayNumber: number | null;
  label: string;
  currency: string;
  unitPrice: number;
  quantity: number;
  total: number;
}

export interface BookingCostingSummary {
  lines: BookingCostingLine[];
  totalsByCurrency: Record<string, number>;
  groupSize: number;
  generatedAt: string;
}

export type BookingStatus =
  | 'draft' | 'tentative' | 'confirmed' | 'partially_paid'
  | 'fully_paid' | 'in_progress' | 'completed' | 'cancelled';

export interface BookingPaxDetail {
  id: string;
  label: string;
  paxName: string;
  /** Traveller's own email — used as a send-to address for the itinerary PDF. */
  email: string | null;
  nationality: string | null;
  gender: 'male' | 'female' | 'other' | '' | null;
  dob: string | null;
  passportNo: string | null;
  passportExpiry: string | null;
  dietaryRestriction: string | null;
  /** Room type UUID this pax is booked into, selected from inventory. */
  roomTypeId: string | null;
  /** Room type display name, sent alongside roomTypeId. */
  roomTypeName: string | null;
}

/** @deprecated Room selection now lives directly on each BookingPaxDetail. Kept for backward compatibility with older bookings. */
export interface BookingRoomAssignment {
  id: string;
  roomTypeId: string | null;
  roomTypeName: string | null;
  paxIds: string[];
}

export interface Booking {
  id: string;
  bookingNumber: string;
  itineraryId: string;
  itineraryTitle: string;
  destination: string;
  agentId: string | null;
  agentName: string | null;
  bookingFileName: string | null;
  customerId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  departureDate: string;
  returnDate: string;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  paxSize: number;
  paxDetails: BookingPaxDetail[];
  roomAssignments: BookingRoomAssignment[];
  costing: BookingCostingSummary | null;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  currency: string;
  status: BookingStatus;
  pdfIntro: string | null;
  pdfOutro: string | null;
  pdfDayOverrides: Record<string, { title?: string; description?: string }>;
  showCostingInPdf: boolean;
  coverTitle: string | null;
  coverSubtitle: string | null;
  pdfBodyHtml: string | null;
  pdfHtml: string | null;
  pdfGeneratedAt: string | null;
  pdfSentAt: string | null;
  pdfSentTo: string[] | null;
  pdfSendCount: number;
  notes: string | null;
  /** Full frozen copy of the itinerary days at booking creation time, including all selections */
  itinerarySnapshot: ItineraryDay[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingPdfImage {
  id: string;
  bookingId: string;
  dayNumber: number | null;
  imageUrl: string;
  caption: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface ItineraryCostingPreview {
  itinerary: { id: string; title: string; destination: string; numberOfDays: number; currency: string };
  costing: BookingCostingSummary;
}

export interface CreateBookingFromItineraryPayload {
  itineraryId: string;
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  agentId?: string;
  agentName?: string;
  bookingFileName?: string;
  departureDate: string;
  returnDate: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  paxSize?: number;
  paxDetails?: BookingPaxDetail[];
  roomAssignments?: BookingRoomAssignment[];
  currency?: string;
  notes?: string;
  /**
   * The exact costing breakdown the office reviewed on the "new costing
   * breakdown" (quote sheet) screen before creating this booking. When
   * provided, the backend stores these numbers as-is instead of
   * recalculating independently — keeping the booking's Cost Breakdown tab
   * identical to what was shown during booking creation.
   */
  costing?: BookingCostingSummary;
}

export interface UpdateBookingPdfPayload {
  pdfIntro?: string;
  pdfOutro?: string;
  pdfDayOverrides?: Record<string, { title?: string; description?: string }>;
  showCostingInPdf?: boolean;
  coverTitle?: string;
  coverSubtitle?: string;
  pdfBodyHtml?: string;
}

export interface WysiwygPdfDocument {
  booking: Booking;
  images: BookingPdfImage[];
  bodyHtml: string;
  coverTitle: string;
  coverSubtitle: string;
}

export interface SendBookingEmailPayload {
  toEmails: string[];
  ccEmails?: string[];
  subject?: string;
  message?: string;
}

// ── API calls ────────────────────────────────────────────────────────────────

export const bookingApi = {
  list: (params?: { status?: BookingStatus; customerId?: string; fromDate?: string; toDate?: string; page?: number; limit?: number }) =>
    apiClient.get<{ data: Booking[]; meta: { total: number; page: number; limit: number; totalPages: number } }>('/bookings', { params }).then((r) => r.data),

  getOne: (id: string) =>
    apiClient.get<Booking>(`/bookings/${id}`).then((r) => r.data),

  previewCosting: (itineraryId: string, groupSize?: number) =>
    apiClient.get<ItineraryCostingPreview>(`/bookings/itinerary/${itineraryId}/costing`, { params: { groupSize } }).then((r) => r.data),

  previewNextNumber: () =>
    apiClient.get<{ bookingNumber: string }>('/bookings/next-number').then((r) => r.data.bookingNumber),

  createFromItinerary: (payload: CreateBookingFromItineraryPayload) =>
    apiClient.post<Booking>('/bookings/from-itinerary', payload).then((r) => r.data),

  update: (id: string, payload: Partial<CreateBookingFromItineraryPayload> & { status?: BookingStatus; totalAmount?: number; paidAmount?: number }) =>
    apiClient.patch<Booking>(`/bookings/${id}`, payload).then((r) => r.data),

  remove: (id: string) =>
    apiClient.delete<{ success: true }>(`/bookings/${id}`).then((r) => r.data),

  getPdfPreview: (id: string) =>
    apiClient.get<{ html: string }>(`/bookings/${id}/pdf-preview`).then((r) => r.data.html),

  updatePdfContent: (id: string, payload: UpdateBookingPdfPayload) =>
    apiClient.patch<Booking>(`/bookings/${id}/pdf-content`, payload).then((r) => r.data),

  getWysiwygDocument: (id: string) =>
    apiClient.get<WysiwygPdfDocument>(`/bookings/${id}/pdf-document`).then((r) => r.data),

  regenerateDefaultBody: (id: string) =>
    apiClient.post<{ bodyHtml: string }>(`/bookings/${id}/pdf-document/regenerate`).then((r) => r.data.bodyHtml),

  pdfDownloadUrl: (id: string) =>
    `${apiClient.defaults.baseURL}/bookings/${id}/pdf`,

  /**
   * Fetches the rendered itinerary PDF as a blob and returns a temporary
   * object URL suitable for an <iframe src="..."> preview. Same auth
   * reasoning as downloadPdf below — a bare <iframe src="/bookings/:id/pdf">
   * would hit the backend with no Authorization header and 401. Callers
   * must revoke the returned URL (window.URL.revokeObjectURL) once done.
   */
  getPdfBlobUrl: async (id: string): Promise<string> => {
    const response = await apiClient.get(`/bookings/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    return window.URL.createObjectURL(blob);
  },

  /**
   * Downloads the rendered itinerary PDF and saves it in the browser.
   *
   * We deliberately do NOT just point an <a href> at the `/pdf` endpoint —
   * that endpoint requires a Bearer token (see `RequirePermission` on
   * BookingsController#downloadPdf), and the token here lives in a
   * `token` cookie that's only ever attached as an Authorization header by
   * the apiClient request interceptor. A bare anchor click is a normal
   * browser navigation, not an axios request, so it never gets that
   * header and the backend responds 401 — which looked like "download
   * doesn't work" since the request just silently failed in a new tab.
   *
   * Fetching the PDF as a blob through apiClient attaches the token like
   * every other request, then we turn the blob into a temporary object URL
   * and click a throwaway link to trigger the browser's native save.
   */
  downloadPdf: async (id: string, filename?: string): Promise<void> => {
    const response = await apiClient.get(`/bookings/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || `${id}-itinerary.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },

  listImages: (id: string) =>
    apiClient.get<BookingPdfImage[]>(`/bookings/${id}/images`).then((r) => r.data),

  uploadImage: (id: string, file: File, dayNumber?: number | null, caption?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (dayNumber !== undefined && dayNumber !== null) form.append('dayNumber', String(dayNumber));
    if (caption) form.append('caption', caption);
    return apiClient
      .post<BookingPdfImage>(`/bookings/${id}/images`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      .then((r) => r.data);
  },

  removeImage: (id: string, imageId: string) =>
    apiClient.delete(`/bookings/${id}/images/${imageId}`).then((r) => r.data),

  sendEmail: (id: string, payload: SendBookingEmailPayload) =>
    apiClient.post<Booking>(`/bookings/${id}/send-email`, payload).then((r) => r.data),
};