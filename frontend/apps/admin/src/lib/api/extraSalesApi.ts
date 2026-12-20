import { apiClient } from './client';

/**
 * Extra Sales (nav → Extra Sales).
 * Mirrors backend/.../bookings/entities/extra-sale.entity.ts and controllers/extra-sales.controller.ts.
 */

export interface ExtraSaleServiceItem {
  id?: string | null;
  name: string;
  category?: string | null;
  [key: string]: unknown;
}

export interface ExtraSalePax {
  name: string;
  price?: number | null;
  [key: string]: unknown;
}

export type ExtraSalePriceBasis = 'per_person' | 'total';

/** Where an extra sale stands with the Super Admin. */
export type ExtraSaleApprovalStatus = 'pending' | 'approved' | 'declined';

/** The Payment Status column of the Extra Sales table (null / missing = not set yet). */
export type ExtraSalePaymentStatus = 'confirmed' | 'cancelled';

/** The list's status filter. 'all' = approved + pending (declined ones only show under 'declined'). */
export type ExtraSaleStatusFilter = 'all' | ExtraSaleApprovalStatus;

/**
 * The approval status of an extra sale. Falls back to the old `isVerified` flag when talking to a backend that
 * pre-dates approval statuses (not verified = pending, verified = approved).
 */
export function approvalStatusOf(x: Pick<ExtraSale, 'approvalStatus' | 'isVerified'>): ExtraSaleApprovalStatus {
  if (x.approvalStatus) return x.approvalStatus;
  return x.isVerified === false ? 'pending' : 'approved';
}

export interface ExtraSale {
  id: string;
  /** e.g. 027EX0001 */
  exNumber: string;
  year: number;
  bookingId: string | null;
  qtNumber: string | null;
  brandId: string | null;
  companyName: string | null;
  /** yyyy-MM-dd */
  serviceDate: string | null;
  paxGroupName: string | null;
  fileNumber: string | null;
  agentName: string | null;
  tourLeader: string | null;
  paxCount: number | null;
  serviceItems: ExtraSaleServiceItem[];
  /** The real itinerary day(s) behind the services (empty on extra sales saved before itinerary days were kept). */
  serviceDays?: unknown[];
  /** The companion booking that holds this extra sale's itinerary (its number is the EX number). */
  extraBookingId?: string | null;
  priceBasis: ExtraSalePriceBasis;
  currency: string;
  unitPrice: number;
  totalAmount: number;
  paxList: ExtraSalePax[];
  review: string | null;
  paymentCollectionBy?: string | null;
  /** The PERSON the allowance is payable to (a name, not an amount). */
  allowancePayable?: string | null;
  /** yyyy-MM-dd */
  allowancePaidDate?: string | null;
  commissionPayable?: number | null;
  /** yyyy-MM-dd */
  commissionPayableDate?: string | null;
  commissionTourLeader?: string | null;
  status: string;
  /** Payment Status column — set from the table's dropdown. */
  paymentStatus?: ExtraSalePaymentStatus | null;
  /** pending → approved | declined, decided by the Super Admin. */
  approvalStatus?: ExtraSaleApprovalStatus;
  declinedAt?: string | null;
  declinedBy?: string | null;
  declinedByName?: string | null;
  declineReason?: string | null;
  /**
   * False until the Super Admin approves (the list shows the row in red with a red lock).
   * Undefined only when talking to a backend that pre-dates verification — treat that as verified.
   */
  isVerified?: boolean;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  verifiedByName?: string | null;
  verificationTaskId?: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtraSaleListParams {
  search?: string;
  year?: number;
  /** Omitted / 'all' = approved + pending. Declined extra sales only come back with status 'declined'. */
  status?: ExtraSaleStatusFilter;
  page?: number;
  limit?: number;
}

export interface ExtraSaleListResponse {
  data: ExtraSale[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

/** One booking in the QT-number search dropdown. */
export interface ExtraSaleBookingHit {
  id: string;
  /** e.g. 026QT0001 */
  bookingNumber: string;
  fileName: string | null;
  agentName: string | null;
  customerName: string | null;
  /** yyyy-MM-dd */
  departureDate: string | null;
  /** yyyy-MM-dd */
  returnDate: string | null;
}

/** What the Create form copies from a booking once its QT number is selected. */
export interface ExtraSaleBookingDetail extends ExtraSaleBookingHit {
  paxSize: number;
  pax: { id: string; label: string; name: string }[];
  hasTourLeader: boolean;
  /** '' when the booking has a tour leader but nobody is assigned yet. */
  tourLeaderName: string;
  /** Every person assigned as a tour leader on the booking (empty when nobody is assigned yet). */
  tourLeaderNames?: string[];
  /** Every guide / tour leader assigned on the booking, any role (tour leaders first). Empty when nobody is assigned. */
  guideNames?: string[];
  /** The company the booking's agent belongs to, and that company's active brands. */
  agentCompanyId?: string | null;
  agentCompanyName?: string | null;
  agentBrandIds?: string[];
  /** The brand to select for the agent's company. */
  agentBrandId?: string | null;
  /** The agent's "Invoicing Company" as stored on the agent (company legal name or brand name). */
  agentInvoicingCompany?: string | null;
  /** The agent's payment terms. */
  agentPaymentTerms?: string | null;
  /** Every guide on the booking (leaders first) with phone / PAN / bank details from Inventory → Guide Staff. */
  guidePeople?: BookingGuidePerson[];
}

export interface BookingGuidePerson {
  name: string;
  /** Assistant guides are listed apart from the CEO / leader / guide drop-down. */
  isAssistant: boolean;
  phone: string;
  panNo: string;
  /** "Bank name, A/C No: …, Branch: …" ('' when none is saved). */
  bankDetails: string;
}

export interface ExtraSaleBrandOption {
  id: string;
  name: string;
  companyId: string;
  companyName: string | null;
}

export interface ExtraSaleFormLookups {
  brands: ExtraSaleBrandOption[];
  guides: string[];
  /** Guides from Inventory with a tour leader role. */
  tourLeaders: string[];
}

/** What the Create Extra Sale form sends. The EX number and the total are worked out by the server. */
export interface CreateExtraSalePayload {
  year: number;
  bookingId?: string;
  brandId: string;
  serviceDate: string;
  paxGroupName: string;
  fileNumber?: string;
  agentName?: string;
  tourLeader?: string;
  paxCount?: number;
  serviceItems: ExtraSaleServiceItem[];
  /** The itinerary day(s) built with the \"Add item\" modal. */
  serviceDays?: unknown[];
  priceBasis: ExtraSalePriceBasis;
  currency: string;
  price: number;
  selectedPaxIds?: string[];
  paxList?: Record<string, unknown>[];
  review?: string;
  paymentCollectionBy?: string;
  /** The person the allowance is payable to (a name). */
  allowancePayable?: string;
  allowancePaidDate?: string;
  commissionPayable?: number;
  commissionPayableDate?: string;
  commissionTourLeader?: string;
}

/** Where an extra sale opens. */
export interface ExtraSaleOpenTarget {
  /** The linked QT booking, or (stand-alone) the extra sale's own booking. */
  bookingId: string;
  standalone: boolean;
  extraBookingId: string;
}

export const extraSalesApi = {
  list: (params: ExtraSaleListParams = {}) =>
    apiClient.get<ExtraSaleListResponse>('/extra-sales', { params }).then((r) => r.data),
  years: () => apiClient.get<number[]>('/extra-sales/years').then((r) => r.data),
  /** Saves the extra sale and returns it with its new EX number. */
  create: (payload: CreateExtraSalePayload) => apiClient.post<ExtraSale>('/extra-sales', payload).then((r) => r.data),
  /** Company (brand) and guide dropdowns of the Create form. */
  formLookups: () => apiClient.get<ExtraSaleFormLookups>('/extra-sales/form-lookups').then((r) => r.data),
  /** Find bookings by QT number / file name / customer (needs 2+ characters). */
  searchBookings: (q: string) =>
    apiClient.get<ExtraSaleBookingHit[]>('/extra-sales/booking-search', { params: { q } }).then((r) => r.data),
  /** The details copied from the selected booking. */
  bookingDetail: (id: string) =>
    apiClient.get<ExtraSaleBookingDetail>(`/extra-sales/bookings/${id}`).then((r) => r.data),
  /** Every extra sale linked to a QT booking (the booking's Extra itinerary tab). */
  byBooking: (bookingId: string) =>
    apiClient.get<ExtraSale[]>(`/extra-sales/by-booking/${bookingId}`).then((r) => r.data),
  /** The extra sale a companion booking belongs to — null for every other booking. */
  byExtraBooking: (bookingId: string) =>
    apiClient.get<ExtraSale | null>(`/extra-sales/by-extra-booking/${bookingId}`).then((r) => r.data || null),
  /** "Approve" — Super Admin only. Marks the extra sale approved and closes its verification task. */
  verify: (id: string) => apiClient.post<ExtraSale>(`/extra-sales/${id}/verify`).then((r) => r.data),
  /** "Decline" — Super Admin only. Hides the extra sale from the main list and closes its verification task. */
  decline: (id: string, reason?: string) =>
    apiClient.post<ExtraSale>(`/extra-sales/${id}/decline`, { reason: reason?.trim() || undefined }).then((r) => r.data),
  /** Sales department / Super Admin — set the Payment Status (confirmed / cancelled). */
  setPaymentStatus: (id: string, status: ExtraSalePaymentStatus) =>
    apiClient.patch<ExtraSale>(`/extra-sales/${id}/payment-status`, { status }).then((r) => r.data),
  /** Where to open an extra sale (creates the booking page of an older extra sale the first time). */
  open: (id: string) => apiClient.post<ExtraSaleOpenTarget>(`/extra-sales/${id}/open`).then((r) => r.data),
};