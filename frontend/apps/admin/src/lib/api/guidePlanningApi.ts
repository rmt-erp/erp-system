import { apiClient } from './client';
import type { InvoiceTrackingStatus } from './bookingApi';

/**
 * Guide Planning sheet (Bookings → Guide Planning). Read-only.
 * Mirrors backend/.../bookings/services/guide-planning.service.ts.
 */

/** One guide / staff member planned on a booking, and the itinerary days they cover. */
export interface GuidePlanningPerson {
  name: string;
  dayNumbers: number[];
}

/** What one guide column shows for a booking. */
export interface GuidePlanningCell {
  /** How many guide slots of this kind the itinerary has. */
  slots: number;
  /** Distinct people picked for those slots. */
  people: GuidePlanningPerson[];
  /** How many of the slots have nobody picked yet. */
  unassigned: number;
}

export interface GuidePlanningRow {
  bookingId: string;
  /** Booking ref number (QT ref). */
  bookingNumber: string | null;
  /** Trip code / booking file name. */
  bookingFileName: string | null;
  agencyName: string | null;
  /** yyyy-MM-dd */
  departureDate: string | null;
  /** yyyy-MM-dd */
  returnDate: string | null;
  paxSize: number;
  /** CEO / Tour Leader / Trekking Guide / City Guide … (every guide slot that is not an assistant). */
  guide: GuidePlanningCell;
  assistantGuide: GuidePlanningCell;
  /** Sales team member = the booking's creator. */
  salesTeam: string | null;
  /** Invoice tracking status of the booking. */
  invoiceStatus: InvoiceTrackingStatus | null;
  /** The booking's own status (draft / confirmed / …). */
  bookingStatus: string;
}

export const guidePlanningApi = {
  list: () => apiClient.get<GuidePlanningRow[]>('/guide-planning').then((r) => r.data),
};