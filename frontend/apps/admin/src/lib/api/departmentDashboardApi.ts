// lib/api/departmentDashboardApi.ts
import { apiClient } from './client';

// Mirrors backend/apps/api-gateway/src/modules/department-dashboard/department-dashboard.service.ts
// Keep these types in sync with that file if the response shape changes.

export interface DepartmentSummary {
  id: string;
  name: string;
  code: string;
  color: string | null;
}

/** Priority / status of a Sales request — same values as the booking task it is built on. */
export type DashboardRequestPriority = 'low' | 'medium' | 'high' | 'urgent';
/** in_progress = On going; confirmed / waitlisted / not_confirmed = the vendor's answer, recorded by Reservation. */
export type DashboardRequestStatus =
  | 'todo'
  | 'in_progress'
  | 'confirmed'
  | 'waitlisted'
  | 'not_confirmed'
  | 'done'
  | 'cancelled';

/** One request Sales sent to this department (Reservation) from the booking's Itinerary table. */
export interface DashboardRequest {
  taskId: string;
  /** Sales' instruction for the department. */
  note: string | null;
  sentById: string | null;
  sentByName: string | null;
  /** ISO timestamp. */
  sentAt: string;
  /** yyyy-MM-dd, or null when Sales set no due date. */
  dueDate: string | null;
  priority: DashboardRequestPriority;
  taskStatus: DashboardRequestStatus;
  /** Multi-package bookings: the itinerary the request is for (null = whole booking). */
  itineraryId: string | null;
  itineraryTitle: string | null;
}

export interface BookingContext {
  bookingId: string;
  bookingNumber: string;
  itineraryTitle: string | null;
  destination: string | null;
  customerName: string | null;
  departureDate: string | null;
  returnDate: string | null;
  /** Status of THIS row only: a DashboardLineStatus, or '' when none has been set yet. */
  status: string;
  /** Status of the booking as a whole (what the Bookings list shows). */
  bookingStatus: string;
  /** Identifies this single row: `<DEPT_CODE>:<dayNumber>:<index within that day>`. */
  lineKey: string;
  dayNumber: number;
  /** Multi-package bookings only: the costing package this row's day belongs to. */
  itineraryId: string | null;
  /** Reservation only: the Sales request(s) behind this row, most pressing first. `request` is `requests[0]`. */
  request: DashboardRequest | null;
  requests: DashboardRequest[];
}

/** Vendor contact snapshot attached to any item that references a vendor. */
export interface VendorContact {
  vendorId: string | null;
  vendorEmail: string | null;
  /** Sales-desk address, when the vendor has one on file — preferred over the general inbox. */
  vendorSalesEmail: string | null;
  vendorPhone: string | null;
  vendorContactPerson: string | null;
}

export interface TransportDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  serviceName: string | null;
  vehicleTypeName: string | null;
  capacity: number | null;
  isReserved: boolean;
  totalPrice: number;
  perPersonPrice: number | null;
  currency: string;
  notes: string | null;
  /** Exact figure from the reviewed itinerary costing sheet, when unambiguously matched (see backend department-dashboard.service.ts). Falls back to totalPrice when null. */
  exactNettPayable: number | null;
}

export interface HotelRoomLineItem {
  roomTypeName: string;
  capacity: number;
  nettPayable: number;
  fitPrice: number;
  gitPrice: number;
}

/** One meal plan / package line for the stay, e.g. "AP Package" with its validity window. */
export interface HotelPackageLineItem {
  name: string;
  duration: string | null;
}

export interface HotelDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  checkIn: string | null;
  checkOut: string | null;
  rooms: HotelRoomLineItem[];
  /** Meal plan / package selected for the stay (e.g. "AP Package"), if any. */
  mealPackages: string[];
  /** Same package selections as `mealPackages`, with duration for detail views. */
  packages: HotelPackageLineItem[];
  /** Additional products/add-ons booked alongside the room (e.g. airport transfer). */
  addOns: string[];
  currency: string;
  notes: string | null;
  /** Exact figure from the reviewed itinerary costing sheet, when unambiguously matched (see backend department-dashboard.service.ts). Falls back to the sum of rooms[].nettPayable when null. */
  exactNettPayable: number | null;
}

export interface PermitDashboardItem extends BookingContext {
  serviceName: string;
  permitName: string | null;
  totalNpr: number;
  totalUsd: number;
  currency: string;
  notes: string | null;
  /** Exact USD figure from the reviewed itinerary costing sheet, when unambiguously matched. Falls back to totalUsd when null. */
  exactTotalUsd: number | null;
  /** Exact NPR figure from the reviewed itinerary costing sheet, when unambiguously matched. Falls back to totalNpr when null. */
  exactTotalNpr: number | null;
}

export interface TicketingDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  sectorName: string | null;
  flightNumber: string | null;
  sellingPrice: number;
  currency: string;
  notes: string | null;
  /** Exact figure from the reviewed itinerary costing sheet, when unambiguously matched. Falls back to sellingPrice when null. */
  exactNettPayable: number | null;
}

/** Guides are an internal service, not a vendor — no VendorContact here. */
export interface GuideDashboardItem extends BookingContext {
  serviceName: string;
  roleName: string | null;
  totalPrice: number;
  perPersonPrice: number | null;
  currency: string;
  notes: string | null;
  /** Exact figure from the reviewed itinerary costing sheet, when unambiguously matched. Falls back to totalPrice when null. */
  exactNettPayable: number | null;
}

export interface ActivitySupplierDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  activityName: string | null;
  totalUsd: number;
  currency: string;
  notes: string | null;
  /** Exact figure from the reviewed itinerary costing sheet, when unambiguously matched. Falls back to totalUsd when null. */
  exactNettPayable: number | null;
}

export type DashboardItem =
  | TransportDashboardItem
  | HotelDashboardItem
  | PermitDashboardItem
  | TicketingDashboardItem
  | GuideDashboardItem
  | ActivitySupplierDashboardItem;

/** Deduplicated vendor referenced by at least one item in the current result set — powers the "Email Vendors" picker. */
export interface DashboardVendorSummary {
  id: string;
  name: string;
  email: string | null;
  salesEmail: string | null;
  phone: string | null;
  contactPerson: string | null;
  /** How many line items in the current result set reference this vendor. */
  itemCount: number;
}

export interface DepartmentDashboardResponse {
  department: DepartmentSummary | null;
  /** True only for super_admin users — controls the department switcher. Everyone else is pinned to their own assigned department. */
  canSwitchDepartment: boolean;
  availableDepartments: DepartmentSummary[];
  supported: boolean;
  /** True for Reservation (Hotel): the dashboard only lists bookings Sales has sent a request for. */
  requestsEnabled: boolean;
  stats: {
    totalBookings: number;
    totalItems: number;
    upcomingCount: number;
    totalsByCurrency: Record<string, number>;
    /** Distinct Sales requests behind the rows shown (0 unless requestsEnabled). */
    requestCount: number;
  };
  items: DashboardItem[];
  /** Vendors behind the current items, for the "Email Vendors" feature. Empty for departments (e.g. Permit) with no vendor concept. */
  vendors: DashboardVendorSummary[];
}

export interface DepartmentDashboardQuery {
  departmentCode?: string;
  search?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  /** Reservation only: 'open' (default) | 'resolved' | 'all' — which of Sales' requests to list. */
  requestStatus?: 'open' | 'resolved' | 'all';
}

export interface SendVendorEmailPayload {
  vendorIds: string[];
  cc?: string[];
  subject: string;
  bodyHtml: string;
  /** Id of the saved "vendor"-category Email Template picked in the compose dialog, if any — logged for the Sent Emails page. */
  templateId?: string;
  /** Add the sender's saved email signature image (Profile → Email Signature) at the end of the email. */
  includeSignature?: boolean;
}

export interface SendVendorEmailResponse {
  sentTo: string[];
  skipped: { vendorId: string; reason: string }[];
}

/** Keep in sync with BookingStatus in backend/apps/api-gateway/src/modules/bookings/entities/booking.entity.ts */
export type BookingStatusValue =
  | 'draft'
  | 'tentative'
  | 'confirmed'
  | 'partially_paid'
  | 'fully_paid'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

/** The only statuses a single dashboard row can be set to. Keep in sync with DASHBOARD_LINE_STATUSES in the backend's update-line-status.dto.ts */
export type DashboardLineStatus = 'confirmed' | 'cancelled' | 'not_available' | 'wait_listed' | 'issued';

export interface UpdateLineStatusResponse {
  bookingId: string;
  lineKey: string;
  status: DashboardLineStatus;
}

export interface UpdateBookingStatusResponse {
  bookingId: string;
  status: BookingStatusValue;
}

export const departmentDashboardApi = {
  getSummary: (query: DepartmentDashboardQuery = {}) =>
    apiClient
      .get<DepartmentDashboardResponse>('/department-dashboard/summary', { params: query })
      .then((r) => r.data),

  /** "Email Vendors" — send one message to the vendors behind the currently selected rows. */
  sendVendorEmail: (payload: SendVendorEmailPayload) =>
    apiClient
      .post<SendVendorEmailResponse>('/department-dashboard/send-vendor-email', payload)
      .then((r) => r.data),

  /** Inline "Status" dropdown on ONE dashboard row — PATCH /department-dashboard/bookings/:bookingId/line-status. Only that row changes. */
  updateLineStatus: (bookingId: string, lineKey: string, status: DashboardLineStatus) =>
    apiClient
      .patch<UpdateLineStatusResponse>(`/department-dashboard/bookings/${bookingId}/line-status`, { lineKey, status })
      .then((r) => r.data),

  /** Whole-booking status — PATCH /department-dashboard/bookings/:bookingId/status (no longer used by the dashboard table). */
  updateBookingStatus: (bookingId: string, status: BookingStatusValue) =>
    apiClient
      .patch<UpdateBookingStatusResponse>(`/department-dashboard/bookings/${bookingId}/status`, { status })
      .then((r) => r.data),
};