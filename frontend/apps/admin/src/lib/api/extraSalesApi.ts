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
  allowancePayable?: number | null;
  /** yyyy-MM-dd */
  allowancePaidDate?: string | null;
  commissionPayable?: number | null;
  /** yyyy-MM-dd */
  commissionPayableDate?: string | null;
  commissionTourLeader?: string | null;
  status: string;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtraSaleListParams {
  search?: string;
  year?: number;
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
  allowancePayable?: number;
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
  /** Where to open an extra sale (creates the booking page of an older extra sale the first time). */
  open: (id: string) => apiClient.post<ExtraSaleOpenTarget>(`/extra-sales/${id}/open`).then((r) => r.data),
};