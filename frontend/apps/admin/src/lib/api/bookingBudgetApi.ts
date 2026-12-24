import { apiClient } from './client';
import type { BudgetItem, BudgetKind, SavedBudget } from '../booking-budget';
import type { BudgetExcelModel } from '../export/BookingBudgetExcel';

/** Review of the preliminary budget: waiting for Super Admin / Admin, or approved (then locked). */
export interface PrelimReview {
  status: 'pending' | 'approved' | 'rejected';
  rejectedByName?: string;
  rejectedAt?: string;
  requestedByName?: string;
  requestedAt?: string;
  approvedByName?: string;
  approvedAt?: string;
  /** Set on approval: the approved preview and budget lines. */
  model?: BudgetExcelModel;
  items?: BudgetItem[];
}

/** The Preliminary and Final budgets stored on a booking (booking_schema.bookings.budget_data). */
export interface BookingBudgets {
  preliminary: (Partial<SavedBudget> & Record<string, unknown>) | null;
  final: (Partial<SavedBudget> & Record<string, unknown>) | null;
  receiptLock?: BudgetReceiptLock;
  editRequests?: BudgetEditRequest[];
  prelimReview?: PrelimReview | null;
}

/** The budget columns that are locked for everyone but Super Admin / Admin. */
export type LockedBudgetField = 'quantity' | 'days' | 'rate';

/** The top section boxes, locked the same way (requested under the row key `header`). */
export type LockedHeaderField =
  | 'company' | 'supplierAgency' | 'qtNumber' | 'paymentTerms' | 'roomRequired' | 'porterRequired' | 'preparedBy'
  | 'tourLeader' | 'ceoLeader' | 'ceoPhone' | 'ceoPan' | 'bankDetails' | 'assistantGuide' | 'assistantPhone' | 'assistantPan';
export type BudgetEditField = LockedBudgetField | LockedHeaderField;
export const HEADER_ROW_KEY = 'header';

/** A request to update locked columns of one budget row. Approved columns can each be saved once. */
export interface BudgetEditRequest {
  id: string;
  kind: BudgetKind;
  rowKey: string;
  rowLabel: string;
  fields: BudgetEditField[];
  remaining: BudgetEditField[];
  applied: Partial<Record<BudgetEditField, number | string>>;
  note: string;
  status: 'pending' | 'approved' | 'rejected' | 'used';
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
}

/** Agents who pay before arrival: the budget is locked until Super Admin / Admin enters the receipt number. */
export interface BudgetReceiptLock {
  paymentTerms: string;
  /** True when the agent's terms are "N days before arrival". */
  applies: boolean;
  /** True while `applies` and no receipt number is entered. */
  locked: boolean;
  receiptNo: string;
  /** The last request sent to Super Admin / Admin, if one is waiting. */
  request: { at: string; by: string } | null;
}

/** One comment thread on a row or section of a budget. */
export interface BudgetCommentThread {
  id: string;
  rowKey: string;
  label: string;
  status: 'open' | 'resolved';
  messages: {
    id: string;
    authorId: string;
    authorName: string;
    text: string;
    type: 'comment' | 'resolved' | 'reopened';
    createdAt: string;
  }[];
}

export const bookingBudgetApi = {
  listComments: (bookingId: string, kind: BudgetKind) =>
    apiClient.get<BudgetCommentThread[]>(`/bookings/${bookingId}/budget-comments/${kind}`).then((r) => r.data),

  addComment: (bookingId: string, kind: BudgetKind, body: { rowKey: string; label: string; text: string }) =>
    apiClient.post<BudgetCommentThread>(`/bookings/${bookingId}/budget-comments/${kind}`, body).then((r) => r.data),

  resolveComment: (bookingId: string, kind: BudgetKind, threadId: string, resolved: boolean) =>
    apiClient.patch<BudgetCommentThread>(`/bookings/${bookingId}/budget-comments/${kind}/${threadId}`, { resolved }).then((r) => r.data),

  deleteComment: (bookingId: string, kind: BudgetKind, threadId: string, messageId: string) =>
    apiClient.delete(`/bookings/${bookingId}/budget-comments/${kind}/${threadId}/${messageId}`).then((r) => r.data),

  /** Both saved budgets of the booking (each is null until first saved). */
  get: (bookingId: string) =>
    apiClient.get<BookingBudgets>(`/bookings/${bookingId}/budget`).then((r) => r.data),

  /** Saves one budget; pass null to clear it. Returns `{ [kind]: saved budget with savedAt / savedBy }`. */
  save: (bookingId: string, kind: BudgetKind, budget: (Omit<SavedBudget, 'savedAt' | 'savedBy'> & { model?: BudgetExcelModel }) | null) =>
    apiClient
      .put<Partial<BookingBudgets>>(`/bookings/${bookingId}/budget/${kind}`, { budget })
      .then((r) => r.data),

  requestReview: (bookingId: string) =>
    apiClient.post<PrelimReview>(`/bookings/${bookingId}/budget-review`).then((r) => r.data),

  /** Super Admin / Admin only. */
  approveReview: (bookingId: string, payload: { model: BudgetExcelModel; items: BudgetItem[] }) =>
    apiClient.put<PrelimReview>(`/bookings/${bookingId}/budget-review/approve`, { payload }).then((r) => r.data),

  /** Super Admin / Admin only. */
  rejectReview: (bookingId: string) =>
    apiClient.put<PrelimReview>(`/bookings/${bookingId}/budget-review/reject`).then((r) => r.data),

  requestEdit: (
    bookingId: string,
    body: { kind: BudgetKind; rowKey: string; rowLabel: string; fields: BudgetEditField[]; note?: string },
  ) => apiClient.post<BudgetEditRequest>(`/bookings/${bookingId}/budget-edit-requests`, body).then((r) => r.data),

  /** Super Admin / Admin only. */
  decideEdit: (bookingId: string, requestId: string, approve: boolean) =>
    apiClient
      .put<BudgetEditRequest>(`/bookings/${bookingId}/budget-edit-requests/${requestId}/decision`, { approve })
      .then((r) => r.data),

  applyEdit: (bookingId: string, requestId: string, field: BudgetEditField, value: number | string) =>
    apiClient
      .put<BudgetEditRequest>(`/bookings/${bookingId}/budget-edit-requests/${requestId}/apply`, { field, value })
      .then((r) => r.data),

  /** Super Admin / Admin only. */
  setReceiptNumber: (bookingId: string, receiptNo: string) =>
    apiClient.put<BudgetReceiptLock>(`/bookings/${bookingId}/receipt-number`, { receiptNo }).then((r) => r.data),

  requestReceiptNumber: (bookingId: string) =>
    apiClient.post<BudgetReceiptLock>(`/bookings/${bookingId}/receipt-number/request`).then((r) => r.data),
};