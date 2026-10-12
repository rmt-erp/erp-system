import { apiClient } from './client';
import type { VendorEmailSection } from './BookingVendorEmailApi';

/**
 * Reservation — vendor invoice verification. Mirrors
 * backend/.../bookings/services/booking-vendor-invoice.service.ts.
 *
 *   Officer (invoices.record)  records number / received date / amount, until approved.
 *   Manager (invoices.approve) approves — approver and date are set by the server.
 *   Approved                   → that vendor's services are blocked; changes go to the Admin.
 */

export type VendorInvoiceStatus = 'pending' | 'approved';
export type VendorInvoiceChangeKind = 'correct_invoice' | 'unblock_service';
export type VendorInvoiceChangeStatus = 'pending' | 'approved' | 'rejected';

export const VENDOR_INVOICE_CHANGE_LABEL: Record<VendorInvoiceChangeKind, string> = {
  correct_invoice: 'Correct the invoice',
  unblock_service: 'Unblock the service',
};

export const VENDOR_INVOICE_CHANGE_HINT: Record<VendorInvoiceChangeKind, string> = {
  correct_invoice: 'The new values replace the old ones and the invoice stays approved.',
  unblock_service: 'The invoice goes back to pending so the service can be changed; the Manager approves it again afterwards.',
};

export interface InvoiceAccess {
  isAdmin: boolean;
  canRecord: boolean;
  canApprove: boolean;
  canView: boolean;
}

export interface VendorInvoiceHistoryEntry {
  at: string;
  action: 'recorded' | 'edited' | 'approved' | 'change_requested' | 'change_approved' | 'change_rejected' | 'reopened';
  byId: string | null;
  byName: string | null;
  note?: string | null;
}

export interface VendorInvoice {
  id: string;
  bookingId: string;
  section: VendorEmailSection;
  vendorId: string | null;
  vendorName: string;
  invoiceNumber: string;
  /** yyyy-MM-dd */
  receivedDate: string;
  amount: number;
  currency: string;
  notes: string | null;
  status: VendorInvoiceStatus;
  recordedByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  history: VendorInvoiceHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface VendorInvoiceProposal {
  invoiceNumber?: string;
  receivedDate?: string;
  amount?: number;
}

export interface VendorInvoiceChange {
  id: string;
  invoiceId: string;
  bookingId: string;
  kind: VendorInvoiceChangeKind;
  reason: string;
  proposed: VendorInvoiceProposal | null;
  status: VendorInvoiceChangeStatus;
  requestedByName: string | null;
  requestedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}

export interface VendorInvoiceRow {
  section: VendorEmailSection;
  sectionLabel: string;
  vendorId: string;
  vendorName: string;
  serviceCount: number;
  firstServiceDate: string | null;
  invoice: VendorInvoice | null;
  /** The vendor's services are blocked (invoice approved). */
  locked: boolean;
  pendingChange: VendorInvoiceChange | null;
}

export interface VendorInvoiceList {
  access: InvoiceAccess;
  vendors: VendorInvoiceRow[];
}

export interface SaveVendorInvoicePayload {
  section: VendorEmailSection;
  vendorId: string;
  invoiceNumber: string;
  receivedDate: string;
  amount: number;
  currency?: string;
  notes?: string;
}

export interface RequestInvoiceChangePayload {
  kind: VendorInvoiceChangeKind;
  reason: string;
  invoiceNumber?: string;
  receivedDate?: string;
  amount?: number;
}

export interface InvoiceQueueAwaiting {
  invoiceId: string;
  bookingId: string;
  bookingNumber: string | null;
  section: VendorEmailSection;
  vendorName: string;
  invoiceNumber: string;
  receivedDate: string;
  amount: number;
  currency: string;
  recordedByName: string | null;
}

export interface InvoiceQueueChange {
  changeId: string;
  invoiceId: string;
  bookingId: string;
  bookingNumber: string | null;
  kind: VendorInvoiceChangeKind;
  reason: string;
  proposed: VendorInvoiceProposal | null;
  vendorName: string | null;
  section: VendorEmailSection | null;
  requestedByName: string | null;
  requestedAt: string;
}

export interface VendorInvoiceQueue {
  access: InvoiceAccess;
  awaitingApproval: InvoiceQueueAwaiting[];
  changeRequests: InvoiceQueueChange[];
}

const base = (bookingId: string) => `/bookings/${bookingId}/vendor-invoices`;

export const vendorInvoiceApi = {
  list: (bookingId: string) => apiClient.get<VendorInvoiceList>(base(bookingId)).then((r) => r.data),

  changes: (bookingId: string) =>
    apiClient.get<VendorInvoiceChange[]>(`${base(bookingId)}/changes`).then((r) => r.data),

  save: (bookingId: string, payload: SaveVendorInvoicePayload) =>
    apiClient.put<VendorInvoice>(base(bookingId), payload).then((r) => r.data),

  approve: (bookingId: string, invoiceId: string) =>
    apiClient.patch<VendorInvoice>(`${base(bookingId)}/${invoiceId}/approve`).then((r) => r.data),

  requestChange: (bookingId: string, invoiceId: string, payload: RequestInvoiceChangePayload) =>
    apiClient.post<VendorInvoiceChange>(`${base(bookingId)}/${invoiceId}/change-requests`, payload).then((r) => r.data),

  decideChange: (bookingId: string, changeId: string, decision: 'approve' | 'reject', note?: string) =>
    apiClient
      .patch<{ change: VendorInvoiceChange; invoice: VendorInvoice }>(`${base(bookingId)}/changes/${changeId}/decision`, {
        decision,
        note: note?.trim() || undefined,
      })
      .then((r) => r.data),

  /** Dashboard: invoices awaiting the Manager + open change requests for the Admin. */
  queue: () => apiClient.get<VendorInvoiceQueue>('/vendor-invoices/queue').then((r) => r.data),
};

export const fmtInvoiceAmount = (amount: number, currency: string) =>
  `${currency} ${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtInvoiceDate = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};
