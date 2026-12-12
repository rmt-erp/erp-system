import { apiClient } from './client';

/**
 * Extra Sale amendments (request → Super Admin approval → edit → log).
 * Mirrors backend/.../bookings/entities/extra-sale-amendment.entity.ts and controllers/extra-sale-amendments.controller.ts.
 */

/**
 * pending   → waiting for the Super Admin
 * approved  → the user may edit the extra sale (once)
 * declined  → the Super Admin said no
 * completed → the edit was saved; `sections` holds the before → after log
 * cancelled → withdrawn by the requester
 */
export type ExtraSaleAmendmentStatus = 'pending' | 'approved' | 'declined' | 'completed' | 'cancelled';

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
  headline: string | null;
  sections: ExtraSaleAmendmentSection[];
  tasksSent: ExtraSaleAmendmentTaskSent[];
  createdAt: string;
  updatedAt: string;
}

/** An amendment that is still in play for its extra sale: asked for, or approved but not yet edited. */
export const isOpenAmendment = (a: Pick<ExtraSaleAmendment, 'status'> | null | undefined): boolean =>
  !!a && (a.status === 'pending' || a.status === 'approved');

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
};