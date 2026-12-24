import { apiClient } from './client';
import type { InvoiceTrackingStatus } from './bookingApi';

/**
 * Transport Planning sheet (Resource Planning → Transport Planning). Read-only.
 * Mirrors backend/.../bookings/services/transport-planning.service.ts.
 */

/** Status of one transport line ('pending' also covers a line with no status yet). */
export type TransportLineStatus = 'pending' | 'booked' | 'planned' | 'confirmed' | 'cancelled';

/** One road captain / vehicle type / vehicle number planned on a booking, and the itinerary days it covers. */
export interface TransportPlanningItem {
  name: string;
  dayNumbers: number[];
}

/** What one column shows for a booking. */
export interface TransportPlanningCell {
  /** How many vehicle slots the itinerary has. */
  slots: number;
  /** Distinct values picked for those slots. */
  items: TransportPlanningItem[];
  /** How many of the slots have nothing picked yet. */
  unassigned: number;
}

/** One booked vehicle on one date. */
export interface TransportPlanningVehicle {
  roadCaptain: string;
  vehicle: string;
  vehicleNumber: string;
  status: TransportLineStatus;
}

/** Everything planned on one booking for one date. */
export interface TransportPlanningDay {
  /** yyyy-MM-dd, or null when the booking has no travel date. */
  date: string | null;
  dayNumbers: number[];
  vehicles: TransportPlanningVehicle[];
}

export interface TransportPlanningRow {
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
  /** Dates (yyyy-MM-dd, sorted) of the itinerary days that have a transport line on them. */
  transportDates: string[];
  /** The plan split by date, in date order. */
  days: TransportPlanningDay[];
  roadCaptain: TransportPlanningCell;
  /** Booked vehicle type. */
  vehicle: TransportPlanningCell;
  vehicleNumber: TransportPlanningCell;
  /** Sales team member = the booking's creator. */
  salesTeam: string | null;
  /** Status of each transport line on this row (Itinerary table → Transport → Status). Every status is listed. */
  transportStatus: { status: TransportLineStatus; count: number }[];
  /** Invoice tracking status of the booking (no longer shown on the sheet). */
  invoiceStatus: InvoiceTrackingStatus | null;
  /** The booking's own status (draft / confirmed / …). */
  bookingStatus: string;
}

export const transportPlanningApi = {
  /** `date` (yyyy-MM-dd) narrows the sheet to that one day. */
  list: (date?: string) => apiClient.get<TransportPlanningRow[]>('/transport-planning', { params: date ? { date } : undefined }).then((r) => r.data),
};