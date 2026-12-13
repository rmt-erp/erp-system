import { apiClient } from './client';
import type { CreateExtraSalePayload } from './extraSalesApi';

/**
 * Extra Sale amendments (request → Super Admin approval → edit → log).
 * Mirrors backend/.../bookings/entities/extra-sale-amendment.entity.ts and controllers/extra-sale-amendments.controller.ts.
 */

/**
 * pending   → waiting for the Super Admin to confirm the request
 * approved  → confirmed: the user may edit the extra sale (the "Amend extra sales" button)
 * declined  → the Super Admin said no to the request
 * submitted → the user edited the extra sale and sent it for verification (nothing changed on it yet)
 * completed → the Super Admin approved the edit and it was applied; `sections` holds the before → after log
 * rejected  → the Super Admin declined the edit; the extra sale stays as it was
 * cancelled → withdrawn by the requester
 */
export type ExtraSaleAmendmentStatus =
  | 'pending'
  | 'approved'
  | 'declined'
  | 'submitted'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export interface ExtraSaleAmendmentChange {
  label: string;
  before: string | null;
  after: string | null;
}

export interface ExtraSaleAmendmentGroup {
  title: string;
  changes: ExtraSaleAmendmentChange[];
}

export interface ExtraSaleAmendmentSection {
  area: 'itinerary' | 'dates' | 'pax' | 'pricing' | 'other';
  title: string;
  groups: ExtraSaleAmendmentGroup[];
}

export interface ExtraSaleAmendmentTaskSent {
  departmentId: string | null;
  departmentName: string;
  taskId: string;
  summary: string;
}

export interface ExtraSaleAmendment {
  id: string;
  extraSaleId: string;
  /** e.g. 027EX0001 */
  exNumber: string;
  /** The QT booking the extra sale is linked to (null for a stand-alone extra sale). */
  bookingId: string | null;
  /** The extra sale's own companion booking. */
  extraBookingId: string | null;
  status: ExtraSaleAmendmentStatus;
  reason: string | null;
  requestedBy: string | null;
  requestedByName: string | null;
  approvalTaskId: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  completedAt: string | null;
  completedBy: string | null;
  completedByName: string | null;
  /** The edited extra sale as the requester sent it (a Create Extra Sale payload) — set once submitted. */
  proposed?: Record<string, unknown> | null;
  submittedAt?: string | null;
  submittedBy?: string | null;
  submittedByName?: string | null;
  verificationTaskId?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  reviewedByName?: string | null;
  reviewNote?: string | null;
  headline: string | null;
  sections: ExtraSaleAmendmentSection[];
  tasksSent: ExtraSaleAmendmentTaskSent[];
  createdAt: string;
  updatedAt: string;
}

/** An amendment that is still in play for its extra sale: asked for, approved but not yet edited, or edited and waiting for verification. */
export const isOpenAmendment = (a: Pick<ExtraSaleAmendment, 'status'> | null | undefined): boolean =>
  !!a && (a.status === 'pending' || a.status === 'approved' || a.status === 'submitted');

export const extraSaleAmendmentsApi = {
  /** "Amend" — asks the Super Admin(s) for approval (task + notification). */
  request: (extraSaleId: string, reason: string) =>
    apiClient.post<ExtraSaleAmendment>('/extra-sale-amendments', { extraSaleId, reason }).then((r) => r.data),
  /** Every amendment of one extra sale, newest first. */
  bySale: (extraSaleId: string) =>
    apiClient.get<ExtraSaleAmendment[]>(`/extra-sale-amendments/by-sale/${extraSaleId}`).then((r) => r.data),
  /** Every amendment of the extra sales linked to a booking (the QT booking, or an extra sale's own booking). */
  byBooking: (bookingId: string) =>
    apiClient.get<ExtraSaleAmendment[]>(`/extra-sale-amendments/by-booking/${bookingId}`).then((r) => r.data),
  getOne: (id: string) => apiClient.get<ExtraSaleAmendment>(`/extra-sale-amendments/${id}`).then((r) => r.data),
  /** "Approve" — Super Admin only. */
  approve: (id: string, note?: string) =>
    apiClient.post<ExtraSaleAmendment>(`/extra-sale-amendments/${id}/approve`, { note: note?.trim() || undefined }).then((r) => r.data),
  /** "Decline" — Super Admin only. */
  decline: (id: string, note?: string) =>
    apiClient.post<ExtraSaleAmendment>(`/extra-sale-amendments/${id}/decline`, { note: note?.trim() || undefined }).then((r) => r.data),
  /** Withdraw a request that has not been decided yet. */
  cancel: (id: string) => apiClient.post<ExtraSaleAmendment>(`/extra-sale-amendments/${id}/cancel`).then((r) => r.data),
  /** The edited extra sale, sent for the Super Admin's verification (nothing changes until it is approved). */
  submit: (id: string, payload: CreateExtraSalePayload) =>
    apiClient.post<ExtraSaleAmendment>(`/extra-sale-amendments/${id}/submit`, payload).then((r) => r.data),
  /** Approve the edit — Super Admin only. Applies it and stores the before → after log. */
  approveChanges: (id: string, note?: string) =>
    apiClient.post<ExtraSaleAmendment>(`/extra-sale-amendments/${id}/approve-changes`, { note: note?.trim() || undefined }).then((r) => r.data),
  /** Decline the edit — Super Admin only. The extra sale stays as it was. */
  declineChanges: (id: string, note?: string) =>
    apiClient.post<ExtraSaleAmendment>(`/extra-sale-amendments/${id}/decline-changes`, { note: note?.trim() || undefined }).then((r) => r.data),
};