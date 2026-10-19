import { apiClient } from './client';

/**
 * Per-booking email to ONE guide / staff member. The email carries only that guide's own days
 * (date · role · program, with activities and activity suppliers) plus the pax details — never the
 * whole itinerary. Mirrors backend/.../bookings/services/booking-guide-email.service.ts.
 */

export interface GuideEmailGuideRow {
  guideId: string;
  guideName: string;
  email: string | null;
  phone: string | null;
  roleNames: string[];
  dayNumbers: number[];
  /** yyyy-MM-dd of the first / last day this guide is needed. */
  firstDate: string | null;
  lastDate: string | null;
}

export interface GuideEmailGuidesResponse {
  /** False when the signed-in user's department may not email guides. */
  canSend: boolean;
  guides: GuideEmailGuideRow[];
}

export interface GuideEmailCompose {
  bookingNumber: string;
  guide: { id: string; name: string; email: string | null };
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyHtml: string;
  dayNumbers: number[];
}

export interface SendGuideEmailPayload {
  guideId: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyHtml: string;
  /** Add the sender's saved email signature image (Profile → Email Signature) at the end of the email. */
  includeSignature?: boolean;
}

const base = (bookingId: string) => `/bookings/${bookingId}/guide-emails`;

export const bookingGuideEmailApi = {
  guides: (bookingId: string) =>
    apiClient.get<GuideEmailGuidesResponse>(`${base(bookingId)}/guides`).then((r) => r.data),

  compose: (bookingId: string, guideId: string) =>
    apiClient.get<GuideEmailCompose>(`${base(bookingId)}/compose`, { params: { guideId } }).then((r) => r.data),

  send: (bookingId: string, payload: SendGuideEmailPayload) =>
    apiClient.post<{ sentTo: string[] }>(`${base(bookingId)}/send`, payload).then((r) => r.data),
};