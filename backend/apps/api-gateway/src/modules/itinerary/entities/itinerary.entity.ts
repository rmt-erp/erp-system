import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, DeleteDateColumn,
} from 'typeorm';
import type { PdfSavedVersionsColumn } from '../../shared/pdf-saved-versions';

// ── Sub-shapes for day activities ────────────────────────────────────────────

export interface ItineraryDayActivity {
  id: string;
  time?: string | null;
  title: string;
  description?: string | null;
  type: 'custom' | 'hotel' | 'transport' | 'airline' | 'guide' | 'activity' | 'permit';
  refId?: string | null;
  refName?: string | null;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string | null;
  durationHours?: number | null;
  notes?: string | null;
}

// A photo attached directly to a day in the plan (not tied to any vendor
// selection) — e.g. scenery shots, reference photos for the client preview.
export interface ItineraryDayImage {
  id: string;
  url: string;
  caption?: string | null;
}

export interface ItineraryDay {
  dayNumber: number;
  title?: string | null;          // editable day title, e.g. "Arrival in Kathmandu"
  activities: ItineraryDayActivity[];
  notes?: string | null;

  _itemOrder?: string[] | null;

  // Selections per day (stored as references to be resolved at render time)
  hotelSelections?: ItineraryHotelSelection[];
  transportSelections?: ItineraryTransportSelection[];
  airlineSelections?: ItineraryAirlineSelection[];
  guideSelections?: ItineraryGuideSelection[];
  permitSelections?: ItineraryPermitSelection[];
  activitySelections?: ItineraryActivitySelection[];
  activitySupplierSelections?: ItineraryActivitySupplierSelection[];

  // Free-standing images attached to this day
  images?: ItineraryDayImage[];
}

// ── Hotel selection for a day ─────────────────────────────────────────────────

export interface ItineraryHotelRoomLine {
  roomTypeName: string;
  capacity: number;              // persons per room
  nettPayable: number;           // per room cost
  fitPrice: number;              // FIT price per room
  gitPrice: number;              // GIT price per room
  agentPriceOverride?: number | null; // manually overridden agent price per room
}

// Meal/product/package add-ons attached to a hotel selection. `mealLines` is
// the legacy per-meal capture (kept for backward-compat pricing — see
// ItineraryService/resolve-pricing.util.ts callers); `packageLines` is the
// current "meal plan / package" mechanism (e.g. "AP Package", "MAP
// Package") the office picks per hotel — this is what the Reservation
// department dashboard surfaces as the hotel's meal package.
export interface ItineraryHotelMealLine {
  name: string;
  unit?: string | null;
  nettRate: number;
  fitRate: number;
  gitRate: number;
  mandatory?: boolean;
}

export interface ItineraryHotelProductLine {
  name: string;
  unit?: string | null;
  nettRate: number;
  fitRate: number;
  gitRate: number;
}

export interface ItineraryHotelPackagePricingRow {
  label: string;
  nett: number;
  fit: number;
  git: number;
}

export interface ItineraryHotelPackageLine {
  name: string;
  duration?: string | null;
  pricing: ItineraryHotelPackagePricingRow[];
}

export interface ItineraryHotelSelection {
  vendorId: string;
  vendorName: string;
  checkIn?: string | null;
  checkOut?: string | null;
  rooms: ItineraryHotelRoomLine[];
  agentId?: string | null;       // selected agent for agent pricing
  agentName?: string | null;
  currency?: string;
  vendorCurrency?: string;
  notes?: string | null;
  partnerGroupId?: string | null;
  partnerGroupName?: string | null;
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  /** Legacy per-meal pricing lines (backward compat). */
  mealLines?: ItineraryHotelMealLine[] | null;
  productLines?: ItineraryHotelProductLine[] | null;
  /** Meal plan / package selected for the stay, e.g. "AP Package". */
  packageLines?: ItineraryHotelPackageLine[] | null;
}

// ── Transport selection ───────────────────────────────────────────────────────

export interface ItineraryTransportSelection {
  vendorId: string;
  vendorName: string;
  serviceId?: string | null;
  serviceName?: string | null;
  vehicleTypeId?: string | null;
  vehicleTypeName?: string | null;
  capacity?: number | null;
  isReserved?: boolean;          // if true, don't divide by pax
  totalPrice: number;
  perPersonPrice?: number | null;
  currency?: string;
  description?: string;
  notes?: string | null;
  // Optional flight details entered on the transport item (plan / booking
  // create / edit / amend). Stored as-is inside the day JSON.
  flightDate?: string | null;    // "yyyy-MM-dd"
  flightTime?: string | null;    // "HH:mm" (24-hour)
  flightNumber?: string | null;  // e.g. "QR 647"
}

// ── Airline selection ─────────────────────────────────────────────────────────

export interface ItineraryAirlineSelection {
  vendorId: string;
  vendorName: string;
  serviceId?: string | null;
  sectorId?: string | null;
  sectorName?: string | null;
  flightNumber?: string | null;
  sellingPrice: number;
  agentPrice?: number | null;
  currency?: string;
  notes?: string | null;
}

// ── Guide selection ───────────────────────────────────────────────────────────

export interface ItineraryGuideSelection {
  serviceId: string;
  serviceName: string;
  roleId?: string | null;
  roleName?: string | null;
  paymentPerDay: number;
  totalPrice: number;
  perPersonPrice?: number | null;
  currency?: string;
  shortDescription?: string;
  notes?: string | null;
}

// ── Permit selection ──────────────────────────────────────────────────────────

export interface ItineraryPermitSelection {
  serviceId: string;
  serviceName: string;
  permitName?: string | null;
  totalNpr: number;
  totalUsd: number;
  currency?: string;
  shortDescription?: string;
  notes?: string | null;
}

// ── Activity selection ────────────────────────────────────────────────────────

export interface ItineraryActivitySelection {
  activityId: string;
  activityName: string;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string;
  description?: string;
  notes?: string | null;
}

// ── Activity Supplier selection ───────────────────────────────────────────────

export interface ItineraryActivitySupplierSelection {
  vendorId: string;
  vendorName: string;
  activityName?: string | null;
  totalUsd: number;
  agentPrice?: number | null;
  currency?: string;
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  notes?: string | null;
}

// ── Agent pricing override ────────────────────────────────────────────────────

export interface ItineraryAgentOverride {
  agentId: string;
  agentName: string;
  /** markup percentage applied on top of selling price */
  markupPct?: number | null;
  /** explicit override map keyed by "type:refId" */
  overrides?: Record<string, number>;
}

// ── Legacy reservation (kept for backward compat) ─────────────────────────────

export interface ItineraryReservation {
  type: 'hotel' | 'transport' | 'airline' | 'guide' | 'activity' | 'permit';
  refId: string;
  refName: string;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string | null;
  notes?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  roomType?: string | null;
  vehicleType?: string | null;
  sector?: string | null;
  flightNumber?: string | null;
  roleId?: string | null;
  roleName?: string | null;
  daysAssigned?: number | null;
  paymentPerDay?: number | null;
  permitType?: string | null;
  activityDayRef?: string | null;
}

export interface ItineraryNoteItem { id: string; content: string; }
export interface ItineraryNoteList  { id: string; title: string; items: ItineraryNoteItem[]; }
export interface ItineraryUntitledSection { id: string; title: string; lists: ItineraryNoteList[]; }

// ── Tour Leader room requirement ─────────────────────────────────────────────
// Capacity-driven (not hotel-specific) — one row per room tier selected to
// cover the tour leader(s), e.g. { roomTypeName: "Single", capacity: 1, quantity: 1 }.
export interface ItineraryTourLeaderRoom {
  roomTypeName: string;
  capacity: number;
  quantity: number;
}

// ── Merge provenance ──────────────────────────────────────────────────────────
// Snapshot (id + title, taken at merge time) of every itinerary that was
// folded into a merged itinerary — see ItineraryService#mergeItineraries.
// Purely informational (titles are frozen at merge time even if the source
// itinerary is later renamed or deleted) so the merged result always shows
// where it came from.
export interface ItineraryMergeSource {
  id: string;
  title: string;
}

// ── Main entity ───────────────────────────────────────────────────────────────

@Entity({ schema: 'auth_schema', name: 'itineraries' })
export class Itinerary {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'fiscal_year_id', type: 'uuid', nullable: true })
  fiscalYearId: string | null;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ name: 'destination', type: 'varchar', length: 500, nullable: true })
  destination: string | null;

  // ── CRM funnel links ─────────────────────────────────────────────────────────
  // Optional trail back to the Lead/Customer/Quotation this itinerary came
  // from, so every itinerary (and, downstream, every Booking created from
  // it — see Booking.leadId/quotationId) is traceable to the CRM record
  // that produced it. Populated either by the "Link to CRM" picker on this
  // form or automatically by ItineraryService#createFromQuotation when the
  // itinerary is built from the quotation detail page's "Build Itinerary"
  // action. All nullable — an itinerary never needs a CRM link to exist.

  @Column({ name: 'lead_id', type: 'uuid', nullable: true })
  leadId: string | null;

  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId: string | null;

  @Column({ name: 'quotation_id', type: 'uuid', nullable: true })
  quotationId: string | null;

  /** Denormalized display name for the linked customer/lead (mirrors Booking.customerName), so list views don't need an extra lookup per row. */
  @Column({ name: 'customer_name', type: 'varchar', nullable: true })
  customerName: string | null;

  // ── NEW: PAX / pricing flags ────────────────────────────────────────────────

  /** Number of days — replaces the old date-derived calculation as source of truth */
  @Column({ name: 'number_of_days', type: 'int', default: 1 })
  numberOfDays: number;

  /** Group size (PAX count) */
  @Column({ name: 'group_size', type: 'int', default: 1 })
  groupSize: number;

  /** Whether GIT/FIT pricing is enabled */
  @Column({ name: 'has_git_fit_pricing', type: 'boolean', default: false })
  hasGitFitPricing: boolean;

  @Column({ name: 'git_fit_type', type: 'varchar', length: 10, nullable: true })
  gitFitType: 'git' | 'fit' | 'nett' | null;

  /** Whether agent pricing is enabled */
  @Column({ name: 'has_agent_pricing', type: 'boolean', default: false })
  hasAgentPricing: boolean;

  /** IDs of selected agents for this itinerary (used for agent-specific pricing) */
  @Column({ name: 'selected_agent_ids', type: 'jsonb', nullable: true, default: [] })
  selectedAgentIds: string[];

  // ── Tour Leader ──────────────────────────────────────────────────────────────

  /** Whether this itinerary includes a tour leader / leaders */
  @Column({ name: 'has_tour_leader', type: 'boolean', default: false })
  hasTourLeader: boolean;

  /** Number of tour leaders accompanying the group */
  @Column({ name: 'tour_leader_count', type: 'int', nullable: true, default: 0 })
  tourLeaderCount: number | null;

  /** Room type(s)/capacity(ies) assigned to cover the tour leader(s) */
  @Column({ name: 'tour_leader_rooms', type: 'jsonb', nullable: true, default: [] })
  tourLeaderRooms: ItineraryTourLeaderRoom[] | null;

  // ── Markup ─────────────────────────────────────────────────────────────────

  /** Whether a markup % should be applied on top of the Quote to get Selling Price */
  @Column({ name: 'has_markup', type: 'boolean', default: false })
  hasMarkup: boolean;

  /** Markup percentage (e.g. 10 = 10%) applied to every Quote column */
  @Column({
    name: 'markup_percent',
    type: 'numeric',
    precision: 6,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  markupPercent: number | null;

  // ── Dates (optional, for calendar/booking features) ─────────────────────────

  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate: string | null;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate: string | null;

  @Column({ name: 'total_days', type: 'int', default: 1 })
  totalDays: number;

  @Column({ name: 'total_nights', type: 'int', default: 0 })
  totalNights: number;

  @Column({ type: 'varchar', length: 30, default: 'draft' })
  status: 'draft' | 'confirmed' | 'cancelled';

  // ── Lock / Unlock (final version protection) ─────────────────────────────
  // Once locked, the itinerary can no longer be edited (plan, PDF content,
  // images, AI rephrase — see ItineraryService#assertNotLocked, called from
  // every mutating method) by anyone who doesn't hold the `itinerary.unlock`
  // permission (admin / super_admin / manager roles — see
  // config/permissions.yml). Locking itself only needs `itinerary.edit`.

  @Column({ name: 'is_locked', type: 'boolean', default: false })
  isLocked: boolean;

  @Column({ name: 'locked_at', type: 'timestamptz', nullable: true })
  lockedAt: Date | null;

  @Column({ name: 'locked_by', type: 'uuid', nullable: true })
  lockedBy: string | null;

  @Column({ name: 'locked_by_name', type: 'varchar', nullable: true })
  lockedByName: string | null;

  @Column({ name: 'unlocked_at', type: 'timestamptz', nullable: true })
  unlockedAt: Date | null;

  @Column({ name: 'unlocked_by', type: 'uuid', nullable: true })
  unlockedBy: string | null;

  @Column({ name: 'unlocked_by_name', type: 'varchar', nullable: true })
  unlockedByName: string | null;

  // ── Verify & Lock request tracking ────────────────────────────────────────
  // Durable record of the last "Request Verify & Lock" click (see
  // ItineraryService#requestLock), independent of the notifications table —
  // notifications are best-effort/ephemeral (can fail to send, get marked
  // read, etc.) while this is the source of truth the dashboard "Requests"
  // widget reads to compute pending/approved/declined status. Cleared back
  // to null once superseded by a newer request; the decline fields are only
  // ever meaningful when they're newer than lockRequestedAt (see
  // ItineraryService#computeLockRequestStatus).

  @Column({ name: 'lock_requested_at', type: 'timestamptz', nullable: true })
  lockRequestedAt: Date | null;

  @Column({ name: 'lock_requested_by', type: 'uuid', nullable: true })
  lockRequestedBy: string | null;

  @Column({ name: 'lock_requested_by_name', type: 'varchar', nullable: true })
  lockRequestedByName: string | null;

  @Column({ name: 'lock_request_declined_at', type: 'timestamptz', nullable: true })
  lockRequestDeclinedAt: Date | null;

  @Column({ name: 'lock_request_declined_by', type: 'uuid', nullable: true })
  lockRequestDeclinedBy: string | null;

  @Column({ name: 'lock_request_declined_by_name', type: 'varchar', nullable: true })
  lockRequestDeclinedByName: string | null;

  @Column({ name: 'lock_request_decline_reason', type: 'text', nullable: true })
  lockRequestDeclineReason: string | null;

  // ── Structured plan content ──────────────────────────────────────────────────

  /** Each element = one day with its selections */
  @Column({ type: 'jsonb', default: [] })
  days: ItineraryDay[];

  /** Legacy reservations blob (backward compat) */
  @Column({ type: 'jsonb', default: [] })
  reservations: ItineraryReservation[];

  @Column({ type: 'jsonb', default: [] })
  noteLists: ItineraryNoteList[];

  @Column({ type: 'jsonb', default: [] })
  untitledSections: ItineraryUntitledSection[];

  /** Selected agent overrides for agent-priced itineraries */
  @Column({ name: 'agent_override', type: 'jsonb', nullable: true })
  agentOverride: ItineraryAgentOverride | null;

  // ── Pricing summary ──────────────────────────────────────────────────────────

  // USD is this business's standard quoting/operating currency (see
  // calculateItineraryCosting's fallbackCurrency, permit-line currency
  // fallback, and every booking-creation default elsewhere in the
  // codebase) — NPR here was a stray default nothing ever intentionally
  // set (no currency picker exists on the itinerary builder), so every
  // itinerary silently fell back to NPR while being priced entirely in
  // USD throughout its pricing sheet and PDF.
  @Column({ name: 'currency', type: 'varchar', length: 10, default: 'USD' })
  currency: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 255, nullable: true })
  createdBy: string | null;

  /**
   * Display name of `createdBy`. NOT a column — filled in by
   * ItineraryService#findAll so list cards can show who created the itinerary.
   */
  createdByName?: string | null;

  // ── Merge provenance ──────────────────────────────────────────────────────
  // Set on an itinerary created by ItineraryService#mergeItineraries — the
  // list of every source itinerary (id + title snapshot) that was combined
  // to produce this one. Null on every ordinary itinerary. The source
  // itineraries themselves are left untouched by a merge (merging is
  // non-destructive/additive), so this is just a record of where the
  // merged content came from.
  @Column({ name: 'merged_from', type: 'jsonb', nullable: true })
  mergedFrom: ItineraryMergeSource[] | null;

  // ── Editable itinerary PDF (WYSIWYG "Edit PDF" editor) ───────────────────
  // Mirrors the equivalent fields on Booking, but lives on the itinerary
  // itself so the office can author the document BEFORE a booking exists.
  // When a booking is later created from this itinerary, its own pdfBodyHtml
  // starts out generated fresh from the (by-then live) itinerary — these
  // fields are not copied automatically, keeping the two documents distinct
  // once a booking exists.

  /** Cover headline (rendered uppercase), e.g. "BEYOND THE TRIANGLE". Null → falls back to the itinerary title. */
  @Column({ name: 'cover_title', type: 'varchar', nullable: true })
  coverTitle: string | null;

  /** Italic line under the cover title, e.g. "Kathmandu · Chitwan · Pokhara". Null → derived from the day titles; "" → hidden. */
  @Column({ name: 'cover_subtitle', type: 'varchar', nullable: true })
  coverSubtitle: string | null;

  /** Cover "Proposal for" line — free text typed by the office (client / group name). Null → hidden on the cover. */
  @Column({ name: 'proposal_for', type: 'varchar', nullable: true })
  proposalFor: string | null;

  /** Cover "Proposal validity" — the date (YYYY-MM-DD) the proposal is valid until, picked by the office. Null → hidden on the cover. */
  @Column({ name: 'proposal_validity', type: 'date', nullable: true })
  proposalValidity: string | null;

  /**
   * Full rich-text HTML body of the itinerary document, authored in the
   * CKEditor-based "Edit PDF" tab. Left null until the office first opens
   * the editor, at which point it's seeded from the live itinerary content.
   */
  @Column({ name: 'pdf_body_html', type: 'text', nullable: true })
  pdfBodyHtml: string | null;

  /** Last saved body of each itinerary type — see shared/pdf-saved-versions.ts. */
  @Column({ name: 'pdf_saved_versions', type: 'jsonb', nullable: true })
  pdfSavedVersions: PdfSavedVersionsColumn | null;

  @Column({ name: 'pdf_generated_at', type: 'timestamptz', nullable: true })
  pdfGeneratedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}