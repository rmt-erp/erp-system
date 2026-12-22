// lib/api/paymentsApi.ts
// Client for backend/apps/api-gateway/src/modules/bookings/controllers/payments.controller.ts.
// The backend controller/service already existed; this client didn't, so
// there was previously no way to read a booking's payment history from the
// frontend. Added for the CRM funnel Phase 2 timeline work (TimelineFeed
// merges "payment received" events into the customer/lead activity feed —
// see crm/components/TImeLIneFeed.tsx), and reusable by any future
// booking-payments UI.
import { apiClient } from './client';

export interface BookingPayment {
  id: string;
  paymentNumber: string;
  bookingId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentDate: string;
  status: string;
  referenceNumber: string | null;
  createdAt: string;
}

export const paymentsApi = {
  list: (params?: { bookingId?: string }) =>
    apiClient.get<BookingPayment[]>('/bookings/payments', { params }).then((r) => r.data),

  get: (id: string) =>
    apiClient.get<BookingPayment>(`/bookings/payments/${id}`).then((r) => r.data),

  /** `revenue` is set when the booking's revenue entry had to be posted again. */
  remove: (id: string) =>
    apiClient.delete<{ revenue?: { status: string; reason?: string } }>(`/bookings/payments/${id}`).then((r) => r.data),
};