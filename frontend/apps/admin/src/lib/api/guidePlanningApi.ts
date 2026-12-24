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

/** The guides of one booking on one date. */
export interface GuidePlanningDay {
  /** yyyy-MM-dd, or null when the booking has no travel date. */
  date: string | null;
  dayNumbers: number[];
  guide: GuidePlanningCell;
  assistantGuide: GuidePlanningCell;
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
  /** Dates (yyyy-MM-dd, sorted) of the itinerary days that have a guide / assistant guide on them. */
  guideDates: string[];
  /** CEO / Tour Leader / Trekking Guide / City Guide … (every guide slot that is not an assistant). */
  /** The plan split by date, in date order. */
  days: GuidePlanningDay[];
  guide: GuidePlanningCell;
  assistantGuide: GuidePlanningCell;
  /** Sales team member = the booking's creator. */
  salesTeam: string | null;
  /** Invoice tracking status of the booking. */
  invoiceStatus: InvoiceTrackingStatus | null;
  /** Status of the booking's budget, or null when none has been prepared. */
  budgetStatus: 'prepared' | 'approval_request' | 'approved' | 'denied' | null;
  /** The booking's own status (draft / confirmed / …). */
  bookingStatus: string;
}

export const guidePlanningApi = {
  /** `date` (yyyy-MM-dd) narrows the sheet to that one day. */
  list: (date?: string) => apiClient.get<GuidePlanningRow[]>('/guide-planning', { params: date ? { date } : undefined }).then((r) => r.data),
};