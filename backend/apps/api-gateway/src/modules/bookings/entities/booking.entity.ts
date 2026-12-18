import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, DeleteDateColumn } from 'typeorm';
import type { BlockStage } from '../utils/block-workflow.util';
import type { PdfSavedVersionsColumn } from '../../shared/pdf-saved-versions';

export enum BookingStatus {
    DRAFT = 'draft',                 // created from itinerary, PDF not yet sent
    TENTATIVE = 'tentative',
    CONFIRMED = 'confirmed',
    PARTIALLY_PAID = 'partially_paid',
    FULLY_PAID = 'fully_paid',
    IN_PROGRESS = 'in_progress',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
}

/** One line of the costing breakdown computed off the itinerary at booking time. */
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
    /** total grouped by currency, e.g. { USD: 1200, NPR: 30000 } */
    totalsByCurrency: Record<string, number>;
    groupSize: number;
    generatedAt: string;
}

/** One passenger's travel-document details, collected at booking time. */
export interface BookingPaxDetail {
    /** Stable client-generated id for this pax. */
    id: string;
    /** Display label, e.g. "1", "2", "3" — one per pax, in form order. */
    label: string;
    /** Full name = first name + LAST NAME. Every e-mail, voucher, PDF and list reads this one. */
    paxName: string;
    /** First name. Optional — bookings saved before the name was split only have `paxName`. */
    firstName?: string;
    /** Last name, stored in capital letters. Optional — see `firstName`. */
    lastName?: string;
    /** Traveller's own email — used as a send-to address for the itinerary PDF. */
    email: string | null;
    nationality: string | null;
    gender: 'male' | 'female' | 'other' | '' | null;
    dob: string | null;
    passportNo: string | null;
    passportExpiry: string | null;
    dietaryRestriction: string | null;
    /** 'single' | 'married' | 'divorced' | 'widowed' — optional, older bookings don't have it. */
    maritalStatus?: string | null;
    /**
     * This pax's ARRIVAL flight date (YYYY-MM-DD). Optional — older bookings don't have it.
     * The three `flight*` fields have always been the arrival flight, so they keep their names (and every old
     * booking keeps working); the departure flight lives in the `departureFlight*` fields below.
     */
    flightDate?: string | null;
    /** This pax's ARRIVAL flight time, HH:mm (24-hour). Optional. */
    flightTime?: string | null;
    /** This pax's ARRIVAL flight number. Optional. */
    flightNumber?: string | null;
    /** This pax's DEPARTURE flight date (YYYY-MM-DD). Optional — only present when set. */
    departureFlightDate?: string | null;
    /** This pax's DEPARTURE flight time, HH:mm (24-hour). Optional. */
    departureFlightTime?: string | null;
    /** This pax's DEPARTURE flight number. Optional. */
    departureFlightNumber?: string | null;
    /**
     * Keys of the itinerary airline items (flights on the day accordion) this pax is travelling on. Picked by the
     * office per pax, never auto-assigned. Optional — absent on older bookings and when no flight is assigned.
     */
    assignedFlights?: string[];
    /** Room type UUID this pax is booked into, selected from inventory. */
    roomTypeId: string | null;
    /** Room type display name, sent alongside roomTypeId. */
    roomTypeName: string | null;
    /** Pre-night stay of this pax (block bookings, set at QT Generate). Absent on every other booking. */
    preNight?: BookingNightStay | null;
    /** Post-night stay of this pax (block bookings, set at QT Generate). Absent on every other booking. */
    postNight?: BookingNightStay | null;
}

/**
 * One pax's stay on the night before (pre-night) or after (post-night) the tour. Pax of the same night with the
 * same `roomNo` share one room, so the room count and who sleeps where can be worked out from the pax list alone.
 */
export interface BookingNightStay {
    stay: boolean;
    roomNo: number | null;
    roomTypeId: string | null;
    roomTypeName: string | null;
}

/** A room booked for this trip, and which pax (by id) are sharing it. */
export interface BookingRoomAssignment {
    id: string;
    roomTypeId: string | null;
    roomTypeName: string | null;
    /** BookingPaxDetail.id values of the pax sharing this room. */
    paxIds: string[];
}

/**
 * One selected itinerary costing package folded into a multi-package
 * booking (see BookingsService#createFromItinerary). Purely informational —
 * used to show which packages made up this booking (e.g. "International
 * Arrival Package", "Cooking Course", "Annapurna Poonhill Trek") and where
 * each one's days start in the combined itinerarySnapshot below.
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
     * package. See BookingsService#createFromItineraryPackages /
     * combineBookingItineraryDays.
     */
    overlapsWithPrevious?: boolean;
}

@Entity({ name: 'bookings', schema: 'booking_schema' })
export class Booking {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    /**
     * Booking ref number, e.g. `026QT0001`.
     *
     * A BLOCK booking has none when it is created — the number is generated the
     * first time the confirmed block booking is amended (see
     * BookingsService#assignBookingNumberIfMissing). Until then the column is
     * NULL in the database. The transformer exposes NULL as '' so the property
     * stays a plain `string` everywhere else in the code base (nothing that
     * already reads `booking.bookingNumber` needs to change); '' is written
     * back as NULL, so the UNIQUE constraint never sees two empty strings.
     */
    @Column({
        name: 'booking_number',
        type: 'varchar',
        unique: true,
        nullable: true,
        transformer: {
            to: (value?: string | null) => (value ? value : null),
            from: (value?: string | null) => value ?? '',
        },
    })
    bookingNumber: string;

    // ── Source itinerary / costing package(s) ────────────────────────────────
    // A booking is created from one or more "costing packages" — locked,
    // verified itineraries Sales has already priced out (e.g. "International
    // Arrival Package", "Cooking Course", "Annapurna Poonhill Trek"). When
    // more than one is selected, their days are concatenated into one
    // continuous itinerarySnapshot (Day 1..N) and their costing lines are
    // combined into a single quote — see BookingsService#createFromItinerary.
    //
    // itineraryId is kept as the *primary* (first-selected) package for
    // backward compatibility with any code that still expects a single
    // itinerary id (e.g. re-fetching the live itinerary as a PDF fallback).
    // itineraryIds carries every selected package, in the order they were
    // picked; for a single-package booking it's just `[itineraryId]`.
    //
    // Nullable: a "service-only" booking (created directly from selected
    // vendors/services, no itinerary at all — see sourceType below) has no
    // itineraryId to store. itineraryIds/packages stay `[]` for that case,
    // same as their existing defaults.
    @Column({ name: 'itinerary_id', type: 'uuid', nullable: true })
    itineraryId: string | null;

    @Column({ name: 'itinerary_ids', type: 'jsonb', default: [] })
    itineraryIds: string[];

    /** Metadata for every costing package folded into this booking (see BookingPackageInfo). */
    @Column({ name: 'packages', type: 'jsonb', default: [] })
    packages: BookingPackageInfo[];

    /**
     * Frozen copy of the itinerary's days/selections at the moment the booking
     * was created, so later edits to the master itinerary don't change a
     * booking that's already been quoted/sent to a customer. For a
     * multi-package booking, this is every selected package's days
     * concatenated in order and renumbered 1..N (see `packages` above for
     * where each package's days start).
     */
    @Column({ name: 'itinerary_snapshot', type: 'jsonb', nullable: true })
    itinerarySnapshot: any;

    /**
     * Which flow created this booking — 'itinerary' (the default: from one
     * or more Verified & Locked costing packages) or 'service' (created
     * directly from selected vendors/services, no itinerary at all — see
     * BookingsService#createFromItinerary's service-only branch). Purely
     * informational: drives whether the Bookings list/detail page shows a
     * package list or a "Service Booking" badge.
     */
    @Column({ name: 'source_type', type: 'varchar', length: 20, default: 'itinerary' })
    sourceType: 'itinerary' | 'service';

    /**
     * 'standard' (the original booking: pax details, costing, invoices,
     * finance…) or 'block' (a room block held for an agent — only the agent,
     * file name, pax size, travel dates and the Single / Double-Twin room
     * counts below are captured; no pax details, costing or finance). Chosen
     * on the first screen of /bookings/new. Orthogonal to sourceType above.
     */
    @Column({ name: 'booking_type', type: 'varchar', length: 20, default: 'standard' })
    bookingType: 'standard' | 'block';

    /** Block bookings only — number of single rooms held. 0 for standard bookings. */
    @Column({ name: 'block_single_rooms', type: 'int', default: 0 })
    blockSingleRooms: number;

    /** Block bookings only — number of double/twin rooms held. 0 for standard bookings. */
    @Column({ name: 'block_double_twin_rooms', type: 'int', default: 0 })
    blockDoubleTwinRooms: number;

    /** Block bookings only — number of rooms held for the tour leader(s). 0 for standard bookings. */
    @Column({ name: 'block_tour_leader_rooms', type: 'int', default: 0 })
    blockTourLeaderRooms: number;

    /**
     * Block bookings only — the step of the block-booking workflow this booking is on
     * (see utils/block-workflow.util.ts). NULL for standard bookings.
     */
    @Column({ name: 'block_stage', type: 'varchar', length: 30, nullable: true })
    blockStage: BlockStage | null;

    /** Block bookings only — when blockStage last changed. */
    @Column({ name: 'block_stage_updated_at', type: 'timestamptz', nullable: true })
    blockStageUpdatedAt: Date | null;

    /** Block bookings only — optional note typed when the departure was cancelled. */
    @Column({ name: 'block_cancel_reason', type: 'text', nullable: true })
    blockCancelReason: string | null;

    /** Combined title, e.g. "International Arrival Package + Cooking Course + Annapurna Poonhill Trek" for multi-package bookings. */
    @Column({ name: 'itinerary_title', type: 'varchar', nullable: true })
    itineraryTitle: string;

    @Column({ name: 'destination', type: 'varchar', nullable: true })
    destination: string | null;

    // ── CRM funnel links ──────────────────────────────────────────────────────
    // Copied from the source Itinerary at createFromItinerary time (see
    // BookingsService#createFromItinerary) so a booking is traceable all the
    // way back to the Lead/Quotation that produced it, mirroring the same
    // link on Itinerary. Nullable — most bookings still won't have one.
    @Column({ name: 'lead_id', type: 'uuid', nullable: true })
    leadId: string | null;

    @Column({ name: 'quotation_id', type: 'uuid', nullable: true })
    quotationId: string | null;

    // ── Agent / booking file ─────────────────────────────────────────────────
    @Column({ name: 'agent_id', type: 'uuid', nullable: true })
    agentId: string | null;

    @Column({ name: 'agent_name', type: 'varchar', nullable: true })
    agentName: string | null;

    /** Free-text office reference / file name for this booking. */
    @Column({ name: 'booking_file_name', type: 'varchar', nullable: true })
    bookingFileName: string | null;

    // ── Customer ──────────────────────────────────────────────────────────────
    @Column({ name: 'customer_id', type: 'uuid', nullable: true })
    customerId: string | null;

    @Column({ name: 'customer_name', type: 'varchar', nullable: true })
    customerName: string | null;

    @Column({ name: 'customer_email', type: 'varchar', nullable: true })
    customerEmail: string | null;

    @Column({ name: 'customer_phone', type: 'varchar', nullable: true })
    customerPhone: string | null;

    // ── Trip details ──────────────────────────────────────────────────────────
    @Column({ name: 'departure_date', type: 'date' })
    departureDate: Date;

    @Column({ name: 'return_date', type: 'date' })
    returnDate: Date;

    @Column({ name: 'adults_count', default: 2 })
    adultsCount: number;

    @Column({ name: 'children_count', default: 0 })
    childrenCount: number;

    @Column({ name: 'infants_count', default: 0 })
    infantsCount: number;

    /** Total pax count driving the pax-details form; sourced from the itinerary's group size. */
    @Column({ name: 'pax_size', type: 'int', default: 1 })
    paxSize: number;

    /** Per-passenger travel-document details (name, nationality, passport, etc.), one entry per pax. */
    @Column({ name: 'pax_details', type: 'jsonb', default: [] })
    paxDetails: BookingPaxDetail[];

    /** Room bookings for the trip, each linking a room type to the pax sharing it. */
    @Column({ name: 'room_assignments', type: 'jsonb', default: [] })
    roomAssignments: BookingRoomAssignment[];

    // ── Costing ───────────────────────────────────────────────────────────────
    @Column({ name: 'costing', type: 'jsonb', nullable: true })
    costing: BookingCostingSummary | null;

    /**
     * Frozen copy of `costing` exactly as it stood the first time this
     * booking was ever saved (at creation, before any edit ever touched
     * it). Never overwritten by BookingsService#update — see that method's
     * "capture once" guard — so it stays the one fixed reference point the
     * booking detail/edit pages compare the *current* costing (with any
     * items added post-creation) against. Null only for the brief window
     * before the very first save completes.
     */
    @Column({ name: 'original_costing', type: 'jsonb', nullable: true })
    originalCosting: BookingCostingSummary | null;

    /**
     * Hotel/transport/airline/guide/permit/activity/activity-supplier items
     * added to this booking AFTER creation, during a later edit — e.g. the
     * office adding an extra transfer or activity once the trip is already
     * booked. Keyed by day number (as a string, since jsonb object keys are
     * always strings) with the same per-type selection arrays as an
     * ItineraryDay, but holding ONLY the newly added items for that day —
     * the original itinerarySnapshot day is never rewritten. Kept separate
     * from itinerarySnapshot (rather than merged into it) specifically so
     * the booking/edit page can always tell "what was originally booked"
     * apart from "what got added later" for the Original vs Updated
     * comparison view.
     */
    @Column({ name: 'added_items', type: 'jsonb', default: {} })
    addedItems: Record<string, any>;

    /**
     * Day numbers the office has removed from this booking during an edit —
     * see the booking Edit page's "Itinerary Days" accordion delete button
     * (BookingDayAccordion's onDeleteDay) and BookingsService#update. These
     * are the ORIGINAL day numbers `itinerarySnapshot` assigned before any
     * deletion, never the renumbered ones shown afterwards — same
     * convention as the New Booking page's transient deletedDayNumbers
     * (see create-booking.dto.ts), except here it's persisted so a deleted
     * day stays gone across reloads instead of only lasting one session.
     *
     * itinerarySnapshot itself is intentionally NEVER rewritten when a day
     * is deleted — it stays the exact locked quote from creation, which is
     * what the Edit page's "Original Pricing Sheet — Locked" always shows.
     * This list is applied on top of itinerarySnapshot wherever the
     * CURRENT day-by-day plan is needed instead (the Edit page's Itinerary
     * Days list, the Updated Pricing Sheet, added-items day numbering).
     */
    @Column({ name: 'deleted_day_numbers', type: 'jsonb', default: [] })
    deletedDayNumbers: number[];

    /**
     * The tour leader(s) the office typed in on the Itinerary table's Guide column — only for a booking whose itinerary
     * includes a tour leader (Itinerary → "Tour leader", with its count). Keyed by the itinerary day number; each value is
     * one name per tour leader slot, in order ('' = nobody typed yet): `{ "1": ["Ram Thapa", ""], "2": ["Ram Thapa", ""] }`.
     * Free text on purpose: a name picked from the Inventory guides and a name that is not in the Inventory are stored alike.
     */
    @Column({ name: 'tour_leader_assignments', type: 'jsonb', default: {} })
    tourLeaderAssignments: Record<string, string[]>;

    @Column({ name: 'total_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    totalAmount: number;

    @Column({ name: 'paid_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    paidAmount: number;

    @Column({ name: 'balance_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    balanceAmount: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.DRAFT })
    status: BookingStatus;

    /**
     * Bumped by one every time a date-change or pax-change amendment is
     * applied (see BookingAmendmentService). The full change history for
     * each bump lives in booking_amendments, keyed by versionFrom/versionTo.
     */
    @Column({ type: 'int', default: 1 })
    version: number;

    // ── Editable itinerary PDF ───────────────────────────────────────────────
    /** Office-editable cover note / intro text shown at the top of the PDF. */
    @Column({ name: 'pdf_intro', type: 'text', nullable: true })
    pdfIntro: string | null;

    /** Office-editable closing note / terms shown at the bottom of the PDF. */
    @Column({ name: 'pdf_outro', type: 'text', nullable: true })
    pdfOutro: string | null;

    /**
     * Per-day overrides the office can edit before sending (title/description
     * text edits, without touching the underlying itinerarySnapshot pricing).
     * Shape: { [dayNumber]: { title?: string; description?: string } }
     */
    @Column({ name: 'pdf_day_overrides', type: 'jsonb', default: {} })
    pdfDayOverrides: Record<string, { title?: string; description?: string }>;

    /** Whether the costing table is visible to the customer in the PDF. */
    @Column({ name: 'show_costing_in_pdf', type: 'boolean', default: true })
    showCostingInPdf: boolean;

    // ── Full WYSIWYG PDF editor (CKEditor) ───────────────────────────────────
    /** Big headline shown over the cover photo, e.g. "STORIES FROM OUR HIMALAYAS". */
    @Column({ name: 'cover_title', type: 'varchar', nullable: true })
    coverTitle: string | null;

    /** Small kicker line above the cover title, e.g. "Stories from our". */
    @Column({ name: 'cover_subtitle', type: 'varchar', nullable: true })
    coverSubtitle: string | null;

    /** Cover "Proposal for" line — free text typed by the office (client / group name). Null → hidden on the cover. */
    @Column({ name: 'proposal_for', type: 'varchar', nullable: true })
    proposalFor: string | null;

    /** Cover "Proposal validity" — the date (YYYY-MM-DD) the proposal is valid until. Null → hidden on the cover. */
    @Column({ name: 'proposal_validity', type: 'date', nullable: true })
    proposalValidity: string | null;

    /**
     * Full rich-text HTML body of the itinerary document, authored in the
     * CKEditor-based "Edit PDF" page. When present, this replaces the
     * auto-assembled pdfIntro/day-blocks/pdfOutro sections wholesale — the
     * office edits one continuous flowing document instead of separate
     * fields, matching the Word template's page layout exactly. Left null
     * for bookings still on the legacy (pre-editor) PDF flow.
     */
    @Column({ name: 'pdf_body_html', type: 'text', nullable: true })
    pdfBodyHtml: string | null;

    /** Last saved body of each itinerary type — see shared/pdf-saved-versions.ts. */
    @Column({ name: 'pdf_saved_versions', type: 'jsonb', nullable: true })
    pdfSavedVersions: PdfSavedVersionsColumn | null;


    /** Last rendered HTML for the PDF (cached so preview === what gets emailed). */
    @Column({ name: 'pdf_html', type: 'text', nullable: true })
    pdfHtml: string | null;

    @Column({ name: 'pdf_generated_at', type: 'timestamptz', nullable: true })
    pdfGeneratedAt: Date | null;

    @Column({ name: 'pdf_sent_at', type: 'timestamptz', nullable: true })
    pdfSentAt: Date | null;

    @Column({ name: 'pdf_sent_to', type: 'jsonb', nullable: true })
    pdfSentTo: string[] | null;

    @Column({ name: 'pdf_send_count', type: 'int', default: 0 })
    pdfSendCount: number;

    // ── Freeze (edit lock) ───────────────────────────────────────────────────
    // A frozen booking is read-only for EVERYONE (including admins) until a
    // Super Admin / Admin / Administrator / Sales Admin unfreezes it. Enforced
    // server-side by BookingsService#assertNotFrozen on every mutating path.
    @Column({ name: 'is_frozen', type: 'boolean', default: false })
    isFrozen: boolean;

    @Column({ name: 'frozen_at', type: 'timestamptz', nullable: true })
    frozenAt: Date | null;

    /** User id of whoever last froze this booking. */
    @Column({ name: 'frozen_by', type: 'uuid', nullable: true })
    frozenBy: string | null;

    /** Display name of whoever last froze it (denormalised so the UI needs no user lookup). */
    @Column({ name: 'frozen_by_name', type: 'varchar', nullable: true })
    frozenByName: string | null;

    // ── Invoice tracking (Bookings list / Department Dashboard table) ────────
    // Set through PATCH /bookings/:id/invoice-tracking — NOT through the normal
    // booking update, so it keeps working after the booking is confirmed/locked.
    /** null = nothing yet · 'bank' · 'invoice_prepared' · 'invoice_sent' · 'invoice_not_prepared' · 'payment_received' · 'locally_paid' */
    @Column({ name: 'invoice_status', type: 'varchar', length: 30, nullable: true })
    invoiceStatus: 'bank' | 'invoice_prepared' | 'invoice_sent' | 'invoice_not_prepared' | 'payment_received' | 'locally_paid' | null;

    /** Date the invoice was issued (YYYY-MM-DD). */
    @Column({ name: 'invoice_date', type: 'date', nullable: true })
    invoiceDate: string | null;

    /** Date the invoice was sent to the customer (YYYY-MM-DD). */
    @Column({ name: 'invoice_sent_date', type: 'date', nullable: true })
    invoiceSentDate: string | null;

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    /**
     * Display name of `createdBy`. NOT a column — filled in by
     * BookingsService (list + detail) so the UI can show who created the booking.
     */
    createdByName?: string | null;

    /**
     * NOT a column — filled in by BookingsService (list + detail). True when the signed-in user is on the sales
     * team of this booking's agent, i.e. may edit / confirm / amend it exactly like its creator.
     */
    isAgentTeamMember?: boolean;

    /**
     * Per-row status set from the Department Dashboard, keyed by line key
     * (`<DEPT_CODE>:<dayNumber>:<index>`). Independent of `status` above, so
     * changing one dashboard row never touches the booking or its other rows.
     */
    @Column({ name: 'line_statuses', type: 'jsonb', default: {} })
    lineStatuses: Record<string, string>;

    // ── Budgets ("Generate budget" on the booking page) ─────────────────────
    // { preliminary?: SavedBudget, final?: SavedBudget } — written ONLY through PUT /bookings/:id/budget/:kind
    // (BookingBudgetService), never through the normal booking update. NULL until a budget is saved.
    @Column({ name: 'budget_data', type: 'jsonb', nullable: true })
    budgetData: { preliminary?: Record<string, any>; final?: Record<string, any> } | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;

    // ── Trash (soft delete) ──────────────────────────────────────────────────
    // Deleting a booking only moves it to the Trash: `deletedAt` is stamped and
    // TypeORM then hides the row from every normal find / query-builder call
    // automatically (list, detail, dashboards, schedulers…). The row — and its
    // booking number, which stays reserved by the UNIQUE constraint — is kept
    // until someone permanently deletes it from the Trash, or restores it
    // (deletedAt back to NULL). See BookingsService#remove / restore /
    // permanentlyDelete.
    @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt: Date | null;

    /** User id of whoever moved this booking to the Trash. */
    @Column({ name: 'deleted_by', type: 'uuid', nullable: true })
    deletedBy: string | null;

    /** Display name of whoever trashed it (denormalised so the Trash page needs no user lookup). */
    @Column({ name: 'deleted_by_name', type: 'varchar', nullable: true })
    deletedByName: string | null;
}