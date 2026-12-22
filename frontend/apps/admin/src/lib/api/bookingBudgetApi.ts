import { apiClient } from './client';
import type { BudgetKind, SavedBudget } from '../booking-budget';

/** The Preliminary and Final budgets stored on a booking (booking_schema.bookings.budget_data). */
export interface BookingBudgets {
  preliminary: (Partial<SavedBudget> & Record<string, unknown>) | null;
  final: (Partial<SavedBudget> & Record<string, unknown>) | null;
  receiptLock?: BudgetReceiptLock;
  editRequests?: BudgetEditRequest[];
}

/** The budget columns that are locked for everyone but Super Admin / Admin. */
export type LockedBudgetField = 'quantity' | 'days' | 'rate' | 'tdsMode' | 'tdsRate';

/** A request to update locked columns of one budget row. Approved columns can each be saved once. */
export interface BudgetEditRequest {
  id: string;
  kind: BudgetKind;
  rowKey: string;
  rowLabel: string;
  fields: LockedBudgetField[];
  remaining: LockedBudgetField[];
  applied: Partial<Record<LockedBudgetField, number | string>>;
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

export const bookingBudgetApi = {
  /** Both saved budgets of the booking (each is null until first saved). */
  get: (bookingId: string) =>
    apiClient.get<BookingBudgets>(`/bookings/${bookingId}/budget`).then((r) => r.data),

  /** Saves one budget; pass null to clear it. Returns `{ [kind]: saved budget with savedAt / savedBy }`. */
  save: (bookingId: string, kind: BudgetKind, budget: Omit<SavedBudget, 'savedAt' | 'savedBy'> | null) =>
    apiClient
      .put<Partial<BookingBudgets>>(`/bookings/${bookingId}/budget/${kind}`, { budget })
      .then((r) => r.data),

  requestEdit: (
    bookingId: string,
    body: { kind: BudgetKind; rowKey: string; rowLabel: string; fields: LockedBudgetField[]; note?: string },
  ) => apiClient.post<BudgetEditRequest>(`/bookings/${bookingId}/budget-edit-requests`, body).then((r) => r.data),

  /** Super Admin / Admin only. */
  decideEdit: (bookingId: string, requestId: string, approve: boolean) =>
    apiClient
      .put<BudgetEditRequest>(`/bookings/${bookingId}/budget-edit-requests/${requestId}/decision`, { approve })
      .then((r) => r.data),

  applyEdit: (bookingId: string, requestId: string, field: LockedBudgetField, value: number | string) =>
    apiClient
      .put<BudgetEditRequest>(`/bookings/${bookingId}/budget-edit-requests/${requestId}/apply`, { field, value })
      .then((r) => r.data),

  /** Super Admin / Admin only. */
  setReceiptNumber: (bookingId: string, receiptNo: string) =>
    apiClient.put<BudgetReceiptLock>(`/bookings/${bookingId}/receipt-number`, { receiptNo }).then((r) => r.data),

  requestReceiptNumber: (bookingId: string) =>
    apiClient.post<BudgetReceiptLock>(`/bookings/${bookingId}/receipt-number/request`).then((r) => r.data),
};