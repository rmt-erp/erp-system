import { apiClient } from './client';
import type { ItineraryDay, AiTone, AiDayFillRequest } from './itineraryApi';

// ── Types ────────────────────────────────────────────────────────────────────

export interface BookingCostingLine {
  category: 'hotel' | 'transport' | 'airline' | 'guide' | 'permit' | 'activity' | 'custom';
  dayNumber: number | null;
  label: string;
  currency: string;
  unitPrice: number;
  quantity: number;
  total: number;
}

export interface BookingCostingSummary {
  lines: BookingCostingLine[];
  totalsByCurrency: Record<string, number>;
  groupSize: number;
  generatedAt: string;
}

export type BookingStatus =
  | 'draft' | 'tentative' | 'confirmed' | 'partially_paid'
  | 'fully_paid' | 'in_progress' | 'completed' | 'cancelled';

export interface BookingPaxDetail {
  id: string;
  label: string;
  /** Full name = first name + LAST NAME ("Asha RAI"). Every screen, PDF and e-mail reads this one. */
  paxName: string;
  /** First name as typed. Optional — bookings saved before the name was split only have `paxName`. */
  firstName?: string | null;
  /** Last name, always in capital letters. Optional — bookings saved before the name was split only have `paxName`. */
  lastName?: string | null;
  /**
   * Traveller's own email. Not collected on the new-booking pax form (a
   * shared booking contact email covers PDF delivery by default — see
   * SendItineraryPdfDialog's fallback to Booking.customerEmail); kept on
   * the type so older bookings that do have per-pax emails still display.
   */
  email: string | null;
  nationality: string | null;
  gender: 'male' | 'female' | 'other' | '' | null;
  dob: string | null;
  passportNo: string | null;
  passportExpiry: string | null;
  dietaryRestriction: string | null;
  /** 'single' | 'married' | 'divorced' | 'widowed'. Optional — older bookings don't have it. */
  maritalStatus?: string | null;
  /**
   * This pax's ARRIVAL flight date, yyyy-MM-dd. Optional — older bookings don't have it.
   * `flightDate` / `flightTime` / `flightNumber` have always been the arrival flight, so they keep their names
   * (older bookings stay valid); the departure flight is in the `departureFlight*` fields below.
   */
  flightDate?: string | null;
  /** This pax's ARRIVAL flight time, HH:mm (24-hour). Optional. */
  flightTime?: string | null;
  /** This pax's ARRIVAL flight number, e.g. "QR 647". Optional. */
  flightNumber?: string | null;
  /** This pax's DEPARTURE flight date, yyyy-MM-dd. Optional. */
  departureFlightDate?: string | null;
  /** This pax's DEPARTURE flight time, HH:mm (24-hour). Optional. */
  departureFlightTime?: string | null;
  /** This pax's DEPARTURE flight number, e.g. "QR 648". Optional. */
  departureFlightNumber?: string | null;
  /**
   * Keys of the itinerary airline items (the flights on the day accordion) this pax is travelling on — see
   * lib/booking-pax-flights.ts. Picked by the office per pax, never assigned automatically. Optional: absent on
   * older bookings and when the pax is on none of the itinerary flights.
   */
  assignedFlights?: string[];
  /**
   * Room type UUID this pax is booked into. Derived/denormalized from
   * whichever BookingRoomAssignment this pax's id appears in — not edited
   * directly on the pax form, since rooms are normally shared across
   * several pax rather than owned by one. Kept here so views that read the
   * room straight off a pax record (e.g. the booking detail page) keep working.
   */
  roomTypeId: string | null;
  /** Room type display name, sent alongside roomTypeId. */
  roomTypeName: string | null;
  /**
   * Pre-night stay of this pax (block bookings — set at QT Generate). Absent on every other booking.
   * Pax of the same night with the same `roomNo` share one room — see lib/booking-night-stay.ts.
   */
  preNight?: BookingNightStay | null;
  /** Post-night stay of this pax (block bookings — set at QT Generate). Absent on every other booking. */
  postNight?: BookingNightStay | null;
}

/** One pax's stay on the night before (pre-night) or after (post-night) the tour. */
export interface BookingNightStay {
  /** true = this pax stays that night. */
  stay: boolean;
  /** Room number within that night; pax with the same number share the room. */
  roomNo: number | null;
  roomTypeId: string | null;
  roomTypeName: string | null;
}

/**
 * The source of truth for room bookings: one entry per physical room, with
 * the pax ids sharing it. A room normally connects more than one pax (Twin,
 * Double, Triple, …) — a "Single" with exactly one pax id is the only case
 * where a room is meant for just one person. See RoomAssignmentSection.
 */
export interface BookingRoomAssignment {
  id: string;
  roomTypeId: string | null;
  roomTypeName: string | null;
  paxIds: string[];
}

/**
 * One selected itinerary costing package folded into a multi-package
 * booking — e.g. "International Arrival Package", "Cooking Course",
 * "Annapurna Poonhill Trek" booked together as one complete booking. Purely
 * informational: shows which packages made up this booking and where each
 * one's days start in the combined itinerarySnapshot.
 */
export interface BookingPackageInfo {
  itineraryId: string;
  title: string;
  destination: string | null;
  /** Number of days this package contributed to the combined snapshot. */
  numberOfDays: number;
  /** How many combined days came before this package's first day (0-based). */
  dayOffset: number;
  /**
   * True when this package's own Day 1 was folded into the previous
   * package's last day (a shared handover/arrival day) rather than
   * starting a fresh combined day. Always false/undefined for the first
   * package.
   */
  overlapsWithPrevious?: boolean;
}

export type InvoiceTrackingStatus =
  | 'bank'
  | 'invoice_prepared'
  | 'invoice_sent'
  | 'invoice_not_prepared'
  | 'payment_received'
  | 'locally_paid';

export interface UpdateInvoiceTrackingPayload {
  invoiceStatus?: InvoiceTrackingStatus | null;
  invoiceDate?: string | null;
  invoiceSentDate?: string | null;
}

export interface Booking {
  id: string;
  bookingNumber: string;
  /** User id of whoever created this booking (null on very old rows). Drives who may edit it. */
  createdBy?: string | null;
  /** Display name of whoever created this booking (null if unknown). Filled in by the API on the list and detail endpoints. */
  createdByName?: string | null;
  /**
   * True when the signed-in user is on the sales team of this booking's agent (filled in by the API on the list and
   * detail endpoints). Such users may edit / confirm / amend the booking exactly like its creator.
   */
  isAgentTeamMember?: boolean;
  /** Trash (soft delete): set only on bookings returned by the Trash list — null / absent on every normal booking. */
  deletedAt?: string | null;
  /** User id of whoever moved this booking to the Trash. */
  deletedBy?: string | null;
  /** Display name of whoever moved this booking to the Trash. */
  deletedByName?: string | null;
  /**
   * Freeze (edit lock). While true the booking is read-only for everyone —
   * including admins — until a Super Admin / Admin / Administrator / Sales
   * Admin unfreezes it. Enforced by the API on every mutating endpoint.
   */
  isFrozen?: boolean;
  /** Invoice tracking shown on the Bookings list / Department Dashboard table. */
  invoiceStatus?: InvoiceTrackingStatus | null;
  /** Date the invoice was issued (YYYY-MM-DD). */
  invoiceDate?: string | null;
  /** Date the invoice was sent (YYYY-MM-DD). */
  invoiceSentDate?: string | null;
  frozenAt?: string | null;
  frozenBy?: string | null;
  frozenByName?: string | null;
  /**
   * 'standard' (the original booking) or 'block' (a room block held for an
   * agent — no pax details, cost breakdown, invoices or finance). Optional
   * so older API responses read as a standard booking.
   */
  bookingType?: 'standard' | 'block';
  /**
   * Block bookings only — the workflow step: created → tasks_assigned → departure_confirmed →
   * qt_generated → handed_over, or cancelled (see blockWorkflowApi.BlockStage). Null / absent for
   * standard bookings.
   */
  blockStage?: 'created' | 'tasks_assigned' | 'departure_confirmed' | 'qt_generated' | 'handed_over' | 'cancelled' | null;
  /** Block bookings only — single rooms held. */
  blockSingleRooms?: number;
  /** Block bookings only — double/twin rooms held. */
  blockDoubleTwinRooms?: number;
  /** Block bookings only — rooms held for the tour leader(s). */
  blockTourLeaderRooms?: number;
  /** Primary (first-selected) itinerary id — kept for backward compatibility. See itineraryIds for every selected package. */
  itineraryId: string;
  /** Every itinerary costing package folded into this booking, in the order they were selected. Just `[itineraryId]` for a single-package booking. */
  itineraryIds: string[];
  /** Display metadata for each selected package — see BookingPackageInfo. */
  packages: BookingPackageInfo[];
  /** Combined title across every selected package, e.g. "Cooking Course + Annapurna Poonhill Trek". */
  itineraryTitle: string;
  destination: string;
  agentId: string | null;
  agentName: string | null;
  bookingFileName: string | null;
  // CRM funnel links (see backend Booking entity's lead_id/quotation_id
  // columns, added in Phase 1) — surfaced here so the CRM timeline/pipeline
  // work in Phase 2 can filter/attribute bookings back to a lead or
  // quotation, mirroring customerId below.
  leadId: string | null;
  quotationId: string | null;
  customerId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  departureDate: string;
  returnDate: string;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  paxSize: number;
  paxDetails: BookingPaxDetail[];
  roomAssignments: BookingRoomAssignment[];
  costing: BookingCostingSummary | null;
  /**
   * Frozen copy of `costing` exactly as it stood the first time this
   * booking was ever saved, before any later edit added items on top of
   * it. Used by the booking Edit page's Original vs Updated comparison —
   * `costing` above is always the CURRENT numbers (including any added
   * items), this is the fixed baseline to compare it against. Falls back
   * to `costing` itself for a booking that's never been edited yet.
   */
  originalCosting: BookingCostingSummary | null;
  /**
   * Hotel/transport/airline/guide/permit/activity/activity-supplier items
   * added to this booking after creation, keyed by day number (as a
   * string key). Same per-type selection array shape as an ItineraryDay,
   * holding only the newly added items for that day — see
   * itinerarySnapshot for the original, untouched items.
   */
  addedItems: Record<string, ItineraryDay> | null;
  /**
   * Day numbers (from itinerarySnapshot, before any deletion) the office
   * has removed from this booking on a previous Edit page visit — see
   * BookingDayAccordion's onDeleteDay on the booking Edit page.
   * itinerarySnapshot itself is never rewritten; this list is applied on
   * top of it wherever the CURRENT day-by-day plan is needed.
   */
  deletedDayNumbers: number[] | null;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  currency: string;
  status: BookingStatus;
  /** Bumped by one every time a date-change or pax-change amendment is applied. */
  version: number;
  pdfIntro: string | null;
  pdfOutro: string | null;
  pdfDayOverrides: Record<string, { title?: string; description?: string }>;
  showCostingInPdf: boolean;
  coverTitle: string | null;
  coverSubtitle: string | null;
  pdfBodyHtml: string | null;
  /** Cover "Proposal for" line. Null → hidden on the cover. */
  proposalFor?: string | null;
  /** Cover "Proposal validity" date, YYYY-MM-DD. Null → hidden on the cover. */
  proposalValidity?: string | null;
  pdfHtml: string | null;
  pdfGeneratedAt: string | null;
  pdfSentAt: string | null;
  pdfSentTo: string[] | null;
  pdfSendCount: number;
  notes: string | null;
  /** Full frozen copy of the itinerary days at booking creation time, including all selections */
  itinerarySnapshot: ItineraryDay[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingPdfImage {
  id: string;
  bookingId: string;
  dayNumber: number | null;
  imageUrl: string;
  caption: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface ItineraryCostingPreview {
  itinerary: { id: string; title: string; destination: string; numberOfDays: number; currency: string };
  costing: BookingCostingSummary;
}

export interface CreateBookingFromItineraryPayload {
  /** Single itinerary id — deprecated in favour of itineraryIds, still accepted for a one-package booking. */
  itineraryId?: string;
  /**
   * One or more itinerary (costing package) ids selected by the office, in
   * the order they should appear in the combined booking — e.g. an
   * "International Arrival Package", a "Cooking Course" and an "Annapurna
   * Poonhill Trek" package booked together. Every id must reference an
   * itinerary that has been Verified & Locked. Takes precedence over
   * itineraryId when both are set.
   */
  itineraryIds?: string[];
  /**
   * Aligned index-for-index with itineraryIds. When true for a package
   * (never meaningful for the first one), that package's own Day 1 is
   * treated as the SAME calendar day as the previous package's last day
   * (e.g. a 2N/3D package's arrival night starting the evening the
   * previous package's last day already covers) instead of a fresh day
   * after it — see combineItinerariesForBooking / the backend's
   * combineBookingItineraryDays. Omit (or leave every entry false) for
   * plain day-by-day concatenation.
   */
  overlapWithPrevious?: boolean[];
  /**
   * Day numbers deleted out of the itinerary preview (see BookingDayAccordion's
   * onDeleteDay) — the ORIGINAL day numbers before any deletion, not the ones
   * shown afterwards once the rest have renumbered.
   *
   * On create (New Booking page, see handleDeleteItineraryDay), these are
   * the day numbers combineItinerariesForBooking assigned to the combined
   * days, and the backend drops them out of its own, independently
   * recombined day sequence before ever saving itinerarySnapshot — see
   * BookingsService#createFromItineraryPackages.
   *
   * On update (booking Edit page), itinerarySnapshot already exists and is
   * never rewritten — this is instead persisted as-is onto
   * Booking.deletedDayNumbers and re-applied on top of itinerarySnapshot
   * every time the CURRENT day-by-day plan is needed, so a day deleted on
   * one Edit visit stays gone on the next. Always send the full current
   * list on update, same as `addedItems` — it's a full replace, not a merge.
   */
  deletedDayNumbers?: number[];
  /**
   * Day-by-day items for a service-only booking (no source itinerary) — same
   * shape as an itinerary's `days` array (ItineraryDay[]). Produced by the
   * "Add Service/Vendor" step on /bookings/new, which reuses the exact same
   * Add Item popup/logic as the itinerary Day Accordion. Required when
   * itineraryId/itineraryIds are omitted; mutually exclusive with them.
   */
  customDays?: any[];
  /** Display title for a service-only booking. Defaults to "Service Booking" server-side when omitted. */
  bookingTitle?: string;
  /** Destination for a service-only booking, if relevant. */
  bookingDestination?: string;
  /**
   * Block booking (see Booking.bookingType). Only sent for a block booking —
   * left out entirely for a standard one, so the standard payload is
   * unchanged.
   */
  bookingType?: 'standard' | 'block';
  blockSingleRooms?: number;
  blockDoubleTwinRooms?: number;
  blockTourLeaderRooms?: number;
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  agentId?: string;
  agentName?: string;
  bookingFileName?: string;
  departureDate: string;
  returnDate: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  paxSize?: number;
  paxDetails?: BookingPaxDetail[];
  roomAssignments?: BookingRoomAssignment[];
  currency?: string;
  notes?: string;
  /**
   * The exact costing breakdown the office reviewed on the "new costing
   * breakdown" (quote sheet) screen before creating this booking. When
   * provided, the backend stores these numbers as-is instead of
   * recalculating independently — keeping the booking's Cost Breakdown tab
   * identical to what was shown during booking creation.
   */
  costing?: BookingCostingSummary;
  /**
   * Items added to this booking after creation (booking Edit page only),
   * keyed by day number. Same per-type selection array shape as an
   * ItineraryDay, holding only the newly added items for that day.
   */
  addedItems?: Record<string, ItineraryDay>;
}

export interface UpdateBookingPdfPayload {
  pdfIntro?: string;
  pdfOutro?: string;
  pdfDayOverrides?: Record<string, { title?: string; description?: string }>;
  showCostingInPdf?: boolean;
  coverTitle?: string;
  coverSubtitle?: string;
  proposalFor?: string;
  /** YYYY-MM-DD, or '' to clear */
  proposalValidity?: string;
  pdfBodyHtml?: string;
  /** Which itinerary type `pdfBodyHtml` is (Descriptive = full, Client = short, Office) — kept as that type's last saved version. */
  pdfVersionLevel?: 'full' | 'short' | 'office';
}

/** Same shape as the itinerary PDF page's document (WysiwygItineraryPdfDocument), plus `booking`. */
export interface WysiwygPdfDocument {
  booking: Booking;
  /** Handle for the editor: `id` is the booking id, `title` is the booking number (used to name the downloaded file). */
  itinerary: { id: string; title: string };
  images: BookingPdfImage[];
  bodyHtml: string;
  coverTitle: string;
  coverSubtitle: string;
  /** Read-only, derived server-side from the departure / return date, e.g. "16 – 26 MAY 2027". '' when no start date. */
  coverDateLine: string;
  /** Editable: who the proposal is for. '' when not set. */
  proposalFor: string;
  /** Editable: proposal valid-until date, YYYY-MM-DD. '' when not set. */
  proposalValidity: string;
  /** Read-only: the booking's creation date, already formatted, e.g. "03 Dec 2026". */
  proposalDate: string;
  /** Read-only: the booking's group size (paxSize). */
  groupSize: number | null;
  /** Last saved body of each itinerary type — the "Generated Itinerary" dropdown. */
  savedVersions?: { full?: string; short?: string; office?: string };
  /** The itinerary type the current saved body was saved as, if known. */
  currentVersion?: 'full' | 'short' | 'office' | null;
}

/** What the PDF page posts to POST /bookings/:id/pdf/live — the editor's current, possibly unsaved, content. */
export interface LiveBookingPdfContent {
  coverTitle: string;
  coverSubtitle: string;
  proposalFor?: string;
  proposalValidity?: string;
  pdfBodyHtml: string;
}

export interface SendBookingEmailPayload {
  toEmails: string[];
  ccEmails?: string[];
  subject?: string;
  message?: string;
  /** Add the sender's saved email signature image (Profile → Email Signature) at the end of the email. */
  includeSignature?: boolean;
}

// ── Supplier status tracking ────────────────────────────────────────────────

export type SupplierType = 'hotel' | 'transport' | 'guide' | 'flight';
export type SupplierBookingStatusValue = 'pending' | 'booked' | 'planned' | 'confirmed' | 'cancelled';

/** One booked vehicle's assignment on a transport row (array index = vehicle slot). */
export interface VehicleAssignment {
  vehicleNumber: string;
  roadCaptainId: string | null;
  roadCaptainName: string | null;
  /** The vehicle type booked for this vehicle, chosen in the itinerary table's "View more" panel. Optional — falls back to the itinerary's type. */
  vehicleTypeId?: string | null;
  vehicleTypeName?: string | null;
  /** International / Mountain transport: the tour officer (inventory guide with a "Tour Officer" role / service) assigned to this vehicle. Optional. */
  tourOfficerId?: string | null;
  tourOfficerName?: string | null;
  /** International / Mountain transport: the pax flight time ("HH:mm") this vehicle was assigned for. One vehicle per distinct flight time on a date. */
  flightTime?: string | null;
  /** The transport vendor picked from the Vehicle Number dropdown's "Vendors" list (optional). */
  vendorId?: string | null;
  vendorName?: string | null;
  /** The vendor's service / route picked in the "View more" panel (optional). */
  serviceId?: string | null;
  serviceName?: string | null;
}

export interface BookingSupplierStatus {
  id: string;
  bookingId: string;
  supplierType: SupplierType;
  supplierName: string;
  vendorId: string | null;
  dayNumber: number | null;
  date: string | null;
  status: SupplierBookingStatusValue;
  confirmationNumber: string | null;
  notes: string | null;
    /** Flights — ticketing time limit date (YYYY-MM-DD). */
  ttlDate?: string | null;
  /** Transport — vehicle number + road captain per booked vehicle. */
  vehicleAssignments?: VehicleAssignment[] | null;
  /** Transport — pick-up time ("HH:mm") set for THIS booking's line; null = the service's own pick-up time applies. */
  pickupTime?: string | null;
  /** Transport — the service `pickupTime` was set for (ignored if the line's service has changed since). */
  pickupTimeServiceId?: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSupplierStatusPayload {
  supplierType: SupplierType;
  supplierName: string;
  dayNumber?: number | null;
  date?: string | null;
  notes?: string;
}

export interface UpdateSupplierStatusPayload {
  supplierName?: string;
  status?: SupplierBookingStatusValue;
  confirmationNumber?: string;
  notes?: string;
  ttlDate?: string | null;
  vehicleAssignments?: VehicleAssignment[] | null;
}

export interface SupplierStatusSummary {
  total: number;
  confirmed: number;
  pending: number;
  cancelled: number;
}

// ── Vouchers ─────────────────────────────────────────────────────────────────

export type VoucherType = 'hotel' | 'transfer';
export type VoucherStatus = 'generated' | 'sent' | 'cancelled';

export interface BookingVoucher {
  id: string;
  voucherNumber: string;
  bookingId: string;
  voucherType: VoucherType;
  vendorId: string | null;
  dayNumber: number | null;
  details: Record<string, any>;
  status: VoucherStatus;
  sentAt: string | null;
  createdAt: string;
}

// ── Amendments (version history) ────────────────────────────────────────────

export type AmendmentType = 'date_change' | 'pax_change' | 'other';

export interface AmendmentFieldChange {
  field: string;
  label: string;
  oldValue: string | number | null;
  newValue: string | number | null;
}

export interface BookingAmendment {
  id: string;
  bookingId: string;
  amendmentType: AmendmentType;
  versionFrom: number;
  versionTo: number;
  changes: AmendmentFieldChange[];
  reason: string | null;
  createdAt: string;
}

export interface CreateAmendmentPayload {
  amendmentType: AmendmentType;
  departureDate?: string;
  returnDate?: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  reason?: string;
}

// ── Revisions (amending a locked booking, with full version history) ────────
//
// Separate from the older date/pax "Amendments" above. A revision is a whole
// version of a locked booking: revision 1 is the booking as locked, every
// amendment adds the next one. The live booking always holds the LATEST.

export type RevisionScope = 'itinerary' | 'invoice' | 'both';

export interface RevisionDayChange {
  dayNumber: number;
  lines: string[];
}

export interface RevisionCostingChange {
  changed: boolean;
  currency: string;
  oldTotal: number;
  newTotal: number;
  oldTotalsByCurrency: Record<string, number>;
  newTotalsByCurrency: Record<string, number>;
}

export interface RevisionChanges {
  days: RevisionDayChange[];
  /** null when the amendment left the costing alone (itinerary details only). */
  costing: RevisionCostingChange | null;
  /** Trip-detail amendments only: one before → after line per change. */
  trip?: RevisionTripChange[];
  /** "Additional booking" amendments only: the days that were added. */
  additional?: { dayNumber: number; kind: 'pre_night' | 'post_night' | 'airport_arrival' | 'airport_departure'; title: string }[];
}

export interface RevisionTripChange {
  field: string;
  label: string;
  oldValue: string | number | null;
  newValue: string | number | null;
}

/** One before → after row of an amendment log. `null` = nothing there (added / removed). */
export interface AmendmentLogChange {
  label: string;
  before: string | null;
  after: string | null;
}

export interface AmendmentLogGroup {
  title: string;
  changes: AmendmentLogChange[];
}

export interface AmendmentLogSection {
  area: 'itinerary' | 'dates' | 'pax' | 'pricing' | 'other';
  title: string;
  groups: AmendmentLogGroup[];
}

/** One amendment of the booking, with what it changed (see GET /bookings/:id/revisions/logs). */
export interface AmendmentLogEntry {
  id: string;
  revisionNumber: number;
  previousRevisionNumber: number | null;
  createdAt: string;
  createdByName: string | null;
  reason: string | null;
  /** "Itinerary updated", "Travel dates and pax details updated" … */
  headline: string;
  sections: AmendmentLogSection[];
}

/** One save of the booking Edit page, with what it changed (see GET /bookings/:id/revisions/edit-logs). */
export interface EditLogEntry {
  id: string;
  createdAt: string;
  createdByName: string | null;
  /** "Itinerary updated", "Pax details and pricing updated" … */
  headline: string;
  sections: AmendmentLogSection[];
}

/** A revision as shown in the history list (no snapshot). */
export interface BookingRevisionSummary {
  id: string;
  bookingId: string;
  /** 1 = the booking as locked; 2.. = each amendment. */
  revisionNumber: number;
  kind: 'original' | 'amendment';
  scope: RevisionScope | 'trip' | 'additional' | null;
  amendedDayNumbers: number[];
  costingChanged: boolean;
  changes: RevisionChanges;
  reason: string | null;
  createdBy: string | null;
  createdByName: string | null;
  /** For kind 'original' this is when the baseline was captured, not when the booking was locked. */
  createdAt: string;
}

/** The booking fields an amendment can change, as they were at that revision. */
export interface BookingRevisionSnapshot {
  itinerarySnapshot: any[];
  packages: BookingPackageInfo[];
  costing: BookingCostingSummary | null;
  totalAmount: number;
  currency: string;
  departureDate: string | null;
  returnDate: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  paxSize: number;
  itineraryTitle: string | null;
  destination: string | null;
  /** Absent on versions saved before trip-detail amendments existed. */
  paxDetails?: BookingPaxDetail[];
  roomAssignments?: BookingRoomAssignment[];
}

export interface BookingRevision extends BookingRevisionSummary {
  snapshot: BookingRevisionSnapshot;
}

export interface CreateBookingRevisionPayload {
  scope: RevisionScope;
  /** Day numbers picked in the Amend modal. Only these may change. */
  dayNumbers: number[];
  /** Edited days keyed by day number. Days not sent are never touched. */
  dayUpdates?: Record<string, any>;
  /** false = itinerary details only: the price and pricing sheet stay exactly as they are. */
  updateCosting: boolean;
  /** Required when updateCosting is true; must be omitted otherwise. */
  costing?: BookingCostingSummary;
  totalAmount?: number;
  reason?: string;
}

export interface CreateBookingRevisionResult {
  booking: Booking;
  revision: BookingRevisionSummary;
  /** true when the booking has a hand-edited PDF that does not follow the day changes on its own. */
  pdfBodyStale: boolean;
}

/** Amend travel dates / pax size / travellers of a locked booking. Every field is optional. */
export interface CreateTripRevisionPayload {
  departureDate?: string;
  returnDate?: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  /** The COMPLETE traveller list after the change. Anyone missing from it is removed. */
  paxDetails?: BookingPaxDetail[];
  roomAssignments?: BookingRoomAssignment[];
  reason?: string;
}

export interface CreateTripRevisionResult {
  booking: Booking;
  revision: BookingRevisionSummary;
  /** Number of supplier lines whose date moved with the departure. */
  supplierDatesShifted: number;
  priceUnchanged: boolean;
  pdfBodyStale: boolean;
}

/**
 * Additional booking on a locked booking: pre nights, post nights, airport arrivals and airport departures, each a
 * new day. The server places the days (arrival, pre night, the trip, post night, departure), renumbers the days
 * around them and moves the travel dates. The price is not changed.
 */
export interface CreateAdditionalBookingPayload {
  additions: { kind: 'pre_night' | 'post_night' | 'airport_arrival' | 'airport_departure'; day: any }[];
  /**
   * Edited traveller details, saved in the SAME version as the additions. Must hold EVERY traveller of the booking
   * (nobody is added or removed this way). Only the personal / flight fields are applied; rooms and stays already
   * saved on a traveller are kept by the server.
   */
  paxDetails?: BookingPaxDetail[];
  /** Who sleeps in which room of pre / post nights that are ALREADY in the booking (hotel, rooms and price stay). */
  nightUpdates?: {
    dayNumber: number;
    hotels: { hotelIndex: number; rooms: { roomNo: number; roomTypeName: string; paxIds: string[] }[] }[];
  }[];
  /**
   * Who takes the airport arrivals / departures that are ALREADY in the booking, and on which flight. One entry per
   * changed transfer with EVERY pax on it after the change (empty = nobody). The transfer itself does not change.
   */
  transferUpdates?: {
    dayNumber: number;
    paxFlights: { paxId: string; flightNumber?: string; flightDate?: string; flightTime?: string }[];
  }[];
  /**
   * Day numbers (as the booking has them now) of pre nights, post nights, airport arrivals and airport departures to
   * REMOVE. Editing a saved night / transfer is a removal of the saved one plus an addition of its new version in the
   * same request (one version).
   */
  removeDayNumbers?: number[];
  reason?: string;
}

export interface CreateAdditionalBookingResult {
  booking: Booking;
  revision: BookingRevisionSummary;
  priceUnchanged: boolean;
  pdfBodyStale: boolean;
  /** Hotel / transport lines that were added and now wait for their department to confirm. */
  pendingLines: number;
}

/** One comment on a booking's discussion thread — see BookingComment entity. */
export interface BookingComment {
  id: string;
  bookingId: string;
  message: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  createdAt: string;
}

/** Task status / priority (see BookingTask entity). */
/**
 * in_progress is shown as "On going". confirmed / waitlisted / not_confirmed ("Not able to confirm") are
 * the vendor's answer, recorded by the department the request was sent to (see lib/task-status.ts).
 */
export type BookingTaskStatus =
  | 'todo'
  | 'in_progress'
  | 'confirmed'
  | 'waitlisted'
  | 'not_confirmed'
  | 'done'
  | 'cancelled';
export type BookingTaskPriority = 'low' | 'medium' | 'high' | 'urgent';

/** One task on a booking's detail page (Communication tab) — see BookingTask entity. */
export interface BookingTask {
  id: string;
  bookingId: string;
  title: string;
  description: string | null;
  status: BookingTaskStatus;
  priority: BookingTaskPriority;
  dueDate: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeEmail: string | null;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingTaskSummary {
  total: number;
  todo: number;
  inProgress: number;
  done: number;
  cancelled: number;
  overdue: number;
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  dueDate?: string;
  priority?: BookingTaskPriority;
  assigneeId?: string;
}

export interface UpdateTaskPayload {
  title?: string;
  description?: string;
  dueDate?: string | null;
  priority?: BookingTaskPriority;
  status?: BookingTaskStatus;
  assigneeId?: string | null;
}

/** One payment recorded against a booking (see BookingPayment entity). */
export interface BookingPayment {
  id: string;
  paymentNumber: string;
  bookingId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  /** yyyy-MM-dd */
  paymentDate: string;
  status: string;
  referenceNumber: string | null;
  createdAt: string;
}

export interface CreateBookingPaymentPayload {
  bookingId: string;
  paymentNumber: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentDate: string;
  status?: string;
  referenceNumber?: string;
}

/** One itinerary used by block bookings, with how many block bookings (and rooms) it carries. */
export interface BlockItinerarySummary {
  /** Itinerary id, or 'none' for block bookings built without an itinerary. */
  itineraryId: string;
  title: string;
  destination: string | null;
  bookingCount: number;
  singleRooms: number;
  doubleTwinRooms: number;
  /** Earliest upcoming arrival (YYYY-MM-DD) among its block bookings, if any. */
  nextDeparture: string | null;
}

// ── API calls ────────────────────────────────────────────────────────────────

export const bookingApi = {
  list: (params?: { status?: BookingStatus; customerId?: string; leadId?: string; agentId?: string; fromDate?: string; toDate?: string; search?: string; page?: number; limit?: number; sortBy?: 'arrival'; bookingType?: 'standard' | 'block'; itineraryId?: string }) =>
    apiClient.get<{ data: Booking[]; meta: { total: number; page: number; limit: number; totalPages: number } }>('/bookings', { params }).then((r) => r.data),

  /** Block bookings grouped by the itinerary they use — the Block Booking view of the All Bookings page. */
  listBlockItineraries: () =>
    apiClient.get<BlockItinerarySummary[]>('/bookings/block-itineraries').then((r) => r.data),

  getOne: (id: string) =>
    apiClient.get<Booking>(`/bookings/${id}`).then((r) => r.data),

  previewCosting: (itineraryId: string, groupSize?: number) =>
    apiClient.get<ItineraryCostingPreview>(`/bookings/itinerary/${itineraryId}/costing`, { params: { groupSize } }).then((r) => r.data),

  // travelDate (yyyy-MM-dd) is the selected departure date on the New
  // Booking form — the backend uses its year to decide the ref number's
  // year prefix (e.g. 026QT vs 027QT). Omit it to preview using the current
  // calendar year (e.g. before any date has been picked yet).
  previewNextNumber: (travelDate?: string) =>
    apiClient
      .get<{ bookingNumber: string }>('/bookings/next-number', { params: travelDate ? { travelDate } : undefined })
      .then((r) => r.data.bookingNumber),

  createFromItinerary: (payload: CreateBookingFromItineraryPayload) =>
    apiClient.post<Booking>('/bookings/from-itinerary', payload).then((r) => r.data),

  update: (
    id: string,
    payload: Partial<CreateBookingFromItineraryPayload> & {
      status?: BookingStatus;
      totalAmount?: number;
      paidAmount?: number;
      balanceAmount?: number;
      /** The working day list saved by the booking Edit page. */
      itinerarySnapshot?: ItineraryDay[] | null;
      packages?: BookingPackageInfo[];
    },
  ) =>
    apiClient.patch<Booking>(`/bookings/${id}`, payload).then((r) => r.data),

  /** May the signed-in user change this booking's Travellers / Rooms counts from the stat cards? */
  getCountsAccess: (id: string) =>
    apiClient.get<{ canUpdate: boolean }>(`/bookings/${id}/counts-access`).then((r) => r.data),

  /**
   * Travellers / Rooms stat cards: change the number of adults / children and, on a block booking, the rooms
   * held. Only the fields sent change. The server keeps pax size, the traveller list and room assignments in step.
   */
  updateCounts: (
    id: string,
    payload: {
      adultsCount?: number;
      childrenCount?: number;
      blockSingleRooms?: number;
      blockDoubleTwinRooms?: number;
      blockTourLeaderRooms?: number;
    },
  ) => apiClient.patch<Booking>(`/bookings/${id}/counts`, payload).then((r) => r.data),

  /** The booking's agent + the email address the "Send Email" column's message goes to by default. */
  getAgentContact: (id: string) =>
    apiClient
      .get<{ agentId: string | null; agentName: string | null; contactPerson: string | null; email: string | null }>(
        `/bookings/${id}/agent-contact`,
      )
      .then((r) => r.data),

  /** Logo of the company assigned to the booking's agent — used on the invoice letterhead. logoUrl is null when there is none. */
  getInvoiceLogo: (id: string) =>
    apiClient
      .get<{ agentId: string | null; invoicingCompany: string | null; companyName: string | null; logoUrl: string | null }>(
        `/bookings/${id}/invoice-logo`,
      )
      .then((r) => r.data),

  /** Emails the itinerary (PDF) and price to the booking's agent — sent from the signed-in user's Gmail. */
  sendAgentEmail: (
    id: string,
    payload: { toEmails?: string[]; ccEmails?: string[]; subject?: string; message?: string; priceLabel?: string; includeSignature?: boolean },
  ) => apiClient.post<{ sentTo: string[] }>(`/bookings/${id}/send-agent-email`, payload).then((r) => r.data),

  /** Invoice dropdown (Sent / Payment received) + invoice date + sent date. Works on confirmed / locked bookings too. */
  updateInvoiceTracking: (id: string, payload: UpdateInvoiceTrackingPayload) =>
    apiClient
      .patch<{ id: string; invoiceStatus: InvoiceTrackingStatus | null; invoiceDate: string | null; invoiceSentDate: string | null }>(
        `/bookings/${id}/invoice-tracking`,
        payload,
      )
      .then((r) => r.data),

  /** Moves the booking to the Trash (soft delete) — it can be restored from there. */
  remove: (id: string) =>
    apiClient.delete<{ success: true }>(`/bookings/${id}`).then((r) => r.data),

  /**
   * Super Admin only — changes the booking's number (QT). The API answers 409 with a readable
   * message when the number is already used by another booking (trashed ones included).
   */
  updateBookingNumber: (id: string, bookingNumber: string) =>
    apiClient.patch<Booking>(`/bookings/${id}/booking-number`, { bookingNumber }).then((r) => r.data),

  /** Trash — deleted bookings, most recently deleted first. */
  listTrash: (params?: { search?: string; page?: number; limit?: number; bookingType?: 'standard' | 'block' }) =>
    apiClient
      .get<{ data: Booking[]; meta: { total: number; page: number; limit: number; totalPages: number } }>('/bookings/trash', { params })
      .then((r) => r.data),

  /** Puts a booking back from the Trash. */
  restore: (id: string) =>
    apiClient.post<Booking>(`/bookings/${id}/restore`).then((r) => r.data),

  /** Permanently deletes a booking that is in the Trash. Cannot be undone. */
  permanentlyDelete: (id: string) =>
    apiClient.delete<{ success: true }>(`/bookings/${id}/permanent`).then((r) => r.data),

  getPdfPreview: (id: string) =>
    apiClient.get<{ html: string }>(`/bookings/${id}/pdf-preview`).then((r) => r.data.html),

  updatePdfContent: (id: string, payload: UpdateBookingPdfPayload) =>
    apiClient.patch<Booking>(`/bookings/${id}/pdf-content`, payload).then((r) => r.data),

  getWysiwygDocument: (id: string) =>
    apiClient.get<WysiwygPdfDocument>(`/bookings/${id}/pdf-document`).then((r) => r.data),

  /** "Regenerate" — a fresh body from the booking's current itinerary at the chosen detail level. Nothing is saved. */
  regenerateDefaultBody: (id: string, detailLevel: 'full' | 'short' | 'office' = 'full') =>
    apiClient
      .post<{ bodyHtml: string }>(`/bookings/${id}/pdf-document/regenerate`, undefined, { params: { detailLevel } })
      .then((r) => r.data.bodyHtml),

  /**
   * Longer timeouts than the apiClient default (30s): a ChatGPT round-trip, and a PDF render through Puppeteer,
   * routinely take longer. Same values as itineraryApi. Scoped to just these requests.
   */
  AI_REPHRASE_TIMEOUT_MS: 90_000,
  PDF_RENDER_TIMEOUT_MS: 120_000,

  /** "Generate with AI" — rephrases the editor's current body HTML. Returns it; nothing is saved. */
  aiRephraseBody: (
    id: string,
    bodyHtml: string,
    detailLevel: 'full' | 'short' = 'full',
    tone: AiTone = 'professional',
    mode: 'rephrase' | 'compose' = 'rephrase',
  ) =>
    apiClient
      .post<{ bodyHtml: string }>(
        `/bookings/${id}/pdf-document/ai-rephrase`,
        { bodyHtml, detailLevel, tone, mode },
        { timeout: bookingApi.AI_REPHRASE_TIMEOUT_MS },
      )
      .then((r) => r.data.bodyHtml),

  /** "Fill page gaps" — extra Day by Day text for days with empty space under them. Returns it; nothing is saved. */
  aiFillDayGaps: (id: string, request: AiDayFillRequest) =>
    apiClient
      .post<{ days: { dayNumber: number; paragraphs: string[] }[] }>(
        `/bookings/${id}/pdf-document/ai-day-fill`,
        request,
        { timeout: bookingApi.AI_REPHRASE_TIMEOUT_MS },
      )
      .then((r) => r.data.days ?? []),

  /** Trip Summary route map: the prompt behind the current map, from the booking's current plan. Read-only. */
  getRouteMapPrompt: (id: string) =>
    apiClient
      .get<{ prompt: string }>(`/bookings/${id}/pdf-document/route-map-prompt`)
      .then((r) => r.data.prompt ?? ''),

  /** Draws a new route map from an edited prompt. Returns the image src (a data URI); nothing is saved. */
  generateRouteMap: (id: string, prompt: string) =>
    apiClient
      .post<{ src: string }>(
        `/bookings/${id}/pdf-document/route-map`,
        { prompt },
        { timeout: bookingApi.AI_REPHRASE_TIMEOUT_MS },
      )
      .then((r) => r.data.src),

  /**
   * Streaming twin of aiRephraseBody over Server-Sent Events, for live "AI is writing…" progress. Raw `fetch`
   * rather than axios (axios buffers the whole response in the browser). Resolves with the final `bodyHtml`;
   * the per-chunk `onChunk` text is raw, possibly mid-tag model output and must never be written into the editor.
   */
  aiRephraseBodyStream: async (
    id: string,
    bodyHtml: string,
    detailLevel: 'full' | 'short' = 'full',
    tone: AiTone = 'professional',
    onChunk?: (delta: string) => void,
  ): Promise<string> => {
    const token = typeof document !== 'undefined'
      ? document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1]
      : undefined;

    const response = await fetch(`${apiClient.defaults.baseURL}/bookings/${id}/pdf-document/ai-rephrase/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${decodeURIComponent(token)}` } : {}),
      },
      body: JSON.stringify({ bodyHtml, detailLevel, tone }),
    });

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => '');
      throw new Error(text || `AI generation failed (${response.status})`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE frames are separated by a blank line ("\n\n").
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? ''; // last (possibly incomplete) frame carried over

      for (const frame of frames) {
        const eventLine = frame.split('\n').find((l) => l.startsWith('event:'));
        const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!eventLine || !dataLine) continue;
        const event = eventLine.slice('event:'.length).trim();
        let payload: any;
        try {
          payload = JSON.parse(dataLine.slice('data:'.length).trim());
        } catch {
          continue;
        }

        if (event === 'chunk') {
          onChunk?.(payload.delta ?? '');
        } else if (event === 'done') {
          return payload.bodyHtml ?? '';
        } else if (event === 'error') {
          throw new Error(payload.message || 'AI generation failed');
        }
      }
    }

    throw new Error('AI generation stream ended unexpectedly');
  },

  pdfDownloadUrl: (id: string) =>
    `${apiClient.defaults.baseURL}/bookings/${id}/pdf`,

  /**
   * Fetches the rendered itinerary PDF as a blob and returns a temporary
   * object URL suitable for an <iframe src="..."> preview. Same auth
   * reasoning as downloadPdf below — a bare <iframe src="/bookings/:id/pdf">
   * would hit the backend with no Authorization header and 401. Callers
   * must revoke the returned URL (window.URL.revokeObjectURL) once done.
   */
  getPdfBlobUrl: async (id: string): Promise<string> => {
    const response = await apiClient.get(`/bookings/${id}/pdf`, {
      responseType: 'blob',
      timeout: bookingApi.PDF_RENDER_TIMEOUT_MS,
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    return window.URL.createObjectURL(blob);
  },

  /**
   * Downloads the rendered itinerary PDF and saves it in the browser.
   *
   * We deliberately do NOT just point an <a href> at the `/pdf` endpoint —
   * that endpoint requires a Bearer token (see `RequirePermission` on
   * BookingsController#downloadPdf), and the token here lives in a
   * `token` cookie that's only ever attached as an Authorization header by
   * the apiClient request interceptor. A bare anchor click is a normal
   * browser navigation, not an axios request, so it never gets that
   * header and the backend responds 401 — which looked like "download
   * doesn't work" since the request just silently failed in a new tab.
   *
   * Fetching the PDF as a blob through apiClient attaches the token like
   * every other request, then we turn the blob into a temporary object URL
   * and click a throwaway link to trigger the browser's native save.
   */
  downloadPdf: async (id: string, filename?: string): Promise<void> => {
    const response = await apiClient.get(`/bookings/${id}/pdf`, {
      responseType: 'blob',
      timeout: bookingApi.PDF_RENDER_TIMEOUT_MS,
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || `${id}-itinerary.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },

  /**
   * Downloads the PDF rendered from the PDF page's *current* in-memory content (POST /pdf/live) instead of
   * whatever was last saved, so the file always matches the live preview. Same reasoning as
   * itineraryApi.downloadPdf; the saved-content download above (GET /pdf) is unchanged and still used by the
   * bookings list.
   */
  downloadLivePdf: async (id: string, liveContent: LiveBookingPdfContent, filename?: string): Promise<void> => {
    const response = await apiClient.post(`/bookings/${id}/pdf/live`, liveContent, {
      responseType: 'blob',
      timeout: bookingApi.PDF_RENDER_TIMEOUT_MS,
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || `${id}-itinerary.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },

  listImages: (id: string) =>
    apiClient.get<BookingPdfImage[]>(`/bookings/${id}/images`).then((r) => r.data),

  /**
   * Returns `{ image, images }` — `image` is the row that was just created, `images` the full re-sorted list.
   * Don't infer "the image just uploaded" from `images` by position (it is sorted by day, not upload time).
   *
   * @param slotIndex 1-based slot number — only meaningful for `dayNumber` 0 (gallery), -1 (section photos) and
   * -2 (header logos). Uploading into the same slot again REPLACES it. Omit for the cover (dayNumber null) and
   * for per-day photos (dayNumber > 0). Same rules as itineraryApi.uploadImage.
   */
  uploadImage: (id: string, file: File, dayNumber?: number | null, caption?: string, slotIndex?: number) => {
    const form = new FormData();
    form.append('file', file);
    if (dayNumber !== undefined && dayNumber !== null) form.append('dayNumber', String(dayNumber));
    if (caption) form.append('caption', caption);
    if (slotIndex !== undefined) form.append('slotIndex', String(slotIndex));
    return apiClient
      .post<{ image: BookingPdfImage; images: BookingPdfImage[] }>(`/bookings/${id}/images`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },

  /** Returns the booking's remaining images. */
  removeImage: (id: string, imageId: string) =>
    apiClient.delete<BookingPdfImage[]>(`/bookings/${id}/images/${imageId}`).then((r) => r.data),

  sendEmail: (id: string, payload: SendBookingEmailPayload) =>
    apiClient.post<Booking>(`/bookings/${id}/send-email`, payload).then((r) => r.data),

  /** Freeze a booking (read-only for everyone). Super Admin / Admin / Administrator / Sales Admin only. */
  freeze: (id: string) =>
    apiClient.post<Booking>(`/bookings/${id}/freeze`).then((r) => r.data),

  /** Lift a freeze so the booking can be edited again. Super Admin / Admin / Administrator / Sales Admin only. */
  unfreeze: (id: string) =>
    apiClient.post<Booking>(`/bookings/${id}/unfreeze`).then((r) => r.data),

  /** One-click convert an accepted (draft/tentative) booking into a confirmed booking — no re-entry required. */
  /** Super Admin only — puts a confirmed booking back to tentative so it can be worked again. */
  unlock: (id: string) =>
    apiClient.post<Booking>(`/bookings/${id}/unlock`).then((r) => r.data),

  confirm: (id: string) =>
    apiClient.post<Booking>(`/bookings/${id}/confirm`).then((r) => r.data),

  // ── Supplier booking status tracking ─────────────────────────────────────

  listSuppliers: (bookingId: string) =>
    apiClient.get<BookingSupplierStatus[]>(`/bookings/${bookingId}/suppliers`).then((r) => r.data),

  supplierSummary: (bookingId: string) =>
    apiClient.get<SupplierStatusSummary>(`/bookings/${bookingId}/suppliers/summary`).then((r) => r.data),

  autoSeedSuppliers: (bookingId: string) =>
    apiClient.post<BookingSupplierStatus[]>(`/bookings/${bookingId}/suppliers/auto-seed`).then((r) => r.data),

  createSupplier: (bookingId: string, payload: CreateSupplierStatusPayload) =>
    apiClient.post<BookingSupplierStatus>(`/bookings/${bookingId}/suppliers`, payload).then((r) => r.data),

  updateSupplier: (bookingId: string, id: string, payload: UpdateSupplierStatusPayload) =>
    apiClient.patch<BookingSupplierStatus>(`/bookings/${bookingId}/suppliers/${id}`, payload).then((r) => r.data),

  /**
   * Itinerary table cells only (status, vehicle number / road captain, guide). Needs bookings.edit OR the
   * bookings.itinerary_update permission — the API still limits each line to the department that owns its band.
   */
  updateItineraryTableLine: (
    bookingId: string,
    id: string,
    payload: Pick<UpdateSupplierStatusPayload, 'status' | 'supplierName' | 'vehicleAssignments'>,
  ) =>
    apiClient
      .patch<BookingSupplierStatus>(`/bookings/${bookingId}/itinerary-table/suppliers/${id}`, payload)
      .then((r) => r.data),

  /**
   * Change the pick-up time of ONE transport line of this booking (the transport service itself is not touched) and
   * notify the people on the booking's Transport task(s). Works on a confirmed booking too.
   */
  updateTransportPickupTime: (
    bookingId: string,
    id: string,
    payload: {
      /** "HH:mm", or null to reset the line to the transport service's own pick-up time. */
      pickupTime: string | null;
      previousPickupTime?: string | null;
      serviceId?: string | null;
      /** On a reset: the service's own time the line goes back to (wording of the notification only). */
      defaultPickupTime?: string | null;
    },
  ) =>
    apiClient
      .patch<BookingSupplierStatus>(`/bookings/${bookingId}/itinerary-table/suppliers/${id}/pickup-time`, payload)
      .then((r) => r.data),

  removeSupplier: (bookingId: string, id: string) =>
    apiClient.delete(`/bookings/${bookingId}/suppliers/${id}`).then((r) => r.data),

  // ── Vouchers ──────────────────────────────────────────────────────────────

  listVouchers: (bookingId: string) =>
    apiClient.get<BookingVoucher[]>(`/bookings/${bookingId}/vouchers`).then((r) => r.data),

  generateVouchers: (bookingId: string, payload?: { voucherType?: VoucherType; vendorId?: string; dayNumber?: number }) =>
    apiClient.post<BookingVoucher[]>(`/bookings/${bookingId}/vouchers/generate`, payload ?? {}).then((r) => r.data),

  markVoucherSent: (bookingId: string, id: string) =>
    apiClient.patch<BookingVoucher>(`/bookings/${bookingId}/vouchers/${id}/mark-sent`).then((r) => r.data),

  removeVoucher: (bookingId: string, id: string) =>
    apiClient.delete(`/bookings/${bookingId}/vouchers/${id}`).then((r) => r.data),

  voucherPdfDownloadUrl: (bookingId: string, id: string) =>
    `${apiClient.defaults.baseURL}/bookings/${bookingId}/vouchers/${id}/pdf`,

  downloadVoucherPdf: async (bookingId: string, id: string, filename?: string): Promise<void> => {
    const response = await apiClient.get(`/bookings/${bookingId}/vouchers/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || `${id}-voucher.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },

  // ── Amendments (version history) ─────────────────────────────────────────

  listAmendments: (bookingId: string) =>
    apiClient.get<BookingAmendment[]>(`/bookings/${bookingId}/amendments`).then((r) => r.data),

  createAmendment: (bookingId: string, payload: CreateAmendmentPayload) =>
    apiClient.post<{ booking: Booking; amendment: BookingAmendment }>(`/bookings/${bookingId}/amendments`, payload).then((r) => r.data),

  // ── Revisions (amend a locked booking + version history) ─────────────────

  listRevisions: (bookingId: string) =>
    apiClient.get<BookingRevisionSummary[]>(`/bookings/${bookingId}/revisions`).then((r) => r.data),

  listAmendmentLogs: (bookingId: string) =>
    apiClient.get<AmendmentLogEntry[]>(`/bookings/${bookingId}/revisions/logs`).then((r) => r.data),

  listEditLogs: (bookingId: string) =>
    apiClient.get<EditLogEntry[]>(`/bookings/${bookingId}/revisions/edit-logs`).then((r) => r.data),

  getRevision: (bookingId: string, revisionNumber: number) =>
    apiClient.get<BookingRevision>(`/bookings/${bookingId}/revisions/${revisionNumber}`).then((r) => r.data),

  createRevision: (bookingId: string, payload: CreateBookingRevisionPayload) =>
    apiClient.post<CreateBookingRevisionResult>(`/bookings/${bookingId}/revisions`, payload).then((r) => r.data),

  createTripRevision: (bookingId: string, payload: CreateTripRevisionPayload) =>
    apiClient.post<CreateTripRevisionResult>(`/bookings/${bookingId}/revisions/trip-details`, payload).then((r) => r.data),

  /** May the signed-in user make an additional booking on this booking? (creator, assigned users, admins …) */
  getAdditionalAccess: (bookingId: string) =>
    apiClient.get<{ canAdd: boolean }>(`/bookings/${bookingId}/revisions/additional-access`).then((r) => r.data),

  createAdditional: (bookingId: string, payload: CreateAdditionalBookingPayload) =>
    apiClient.post<CreateAdditionalBookingResult>(`/bookings/${bookingId}/revisions/additional`, payload).then((r) => r.data),

  // ── Comments (discussion thread — used by BookingCommentsPanel) ─────────

  listComments: (bookingId: string) =>
    apiClient.get<BookingComment[]>(`/bookings/${bookingId}/comments`).then((r) => r.data),

  createComment: (bookingId: string, message: string) =>
    apiClient.post<BookingComment>(`/bookings/${bookingId}/comments`, { message }).then((r) => r.data),

  removeComment: (bookingId: string, id: string) =>
    apiClient.delete<{ success: true }>(`/bookings/${bookingId}/comments/${id}`).then((r) => r.data),

  // ── Tasks (to-do list on the booking detail page's Communication tab) ───

  listTasks: (bookingId: string) =>
    apiClient.get<BookingTask[]>(`/bookings/${bookingId}/tasks`).then((r) => r.data),

  taskSummary: (bookingId: string) =>
    apiClient.get<BookingTaskSummary>(`/bookings/${bookingId}/tasks/summary`).then((r) => r.data),

  createTask: (bookingId: string, payload: CreateTaskPayload) =>
    apiClient.post<BookingTask>(`/bookings/${bookingId}/tasks`, payload).then((r) => r.data),

  updateTask: (bookingId: string, id: string, payload: UpdateTaskPayload) =>
    apiClient.patch<BookingTask>(`/bookings/${bookingId}/tasks/${id}`, payload).then((r) => r.data),

  completeTask: (bookingId: string, id: string) =>
    apiClient.patch<BookingTask>(`/bookings/${bookingId}/tasks/${id}/complete`, {}).then((r) => r.data),

  removeTask: (bookingId: string, id: string) =>
    apiClient.delete<{ success: true }>(`/bookings/${bookingId}/tasks/${id}`).then((r) => r.data),

  // ── Payments (Invoice tab on the booking detail page) ───────────────────
  // Backed by PaymentsController — note the URL shape is /bookings/payments
  // with a bookingId filter, not /bookings/:id/payments like most of the
  // other nested resources above.

  listPayments: (bookingId: string) =>
    apiClient.get<BookingPayment[]>('/bookings/payments', { params: { bookingId } }).then((r) => r.data),

  createPayment: (payload: CreateBookingPaymentPayload) =>
    apiClient.post<BookingPayment>('/bookings/payments', payload).then((r) => r.data),
};