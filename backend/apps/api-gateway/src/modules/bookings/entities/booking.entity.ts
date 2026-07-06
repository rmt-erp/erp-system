import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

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

@Entity({ name: 'bookings', schema: 'booking_schema' })
export class Booking {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_number', unique: true })
    bookingNumber: string;

    // ── Source itinerary ─────────────────────────────────────────────────────
    @Column({ name: 'itinerary_id', type: 'uuid' })
    itineraryId: string;

    /**
     * Frozen copy of the itinerary's days/selections at the moment the booking
     * was created, so later edits to the master itinerary don't change a
     * booking that's already been quoted/sent to a customer.
     */
    @Column({ name: 'itinerary_snapshot', type: 'jsonb', nullable: true })
    itinerarySnapshot: any;

    @Column({ name: 'itinerary_title', type: 'varchar', nullable: true })
    itineraryTitle: string;

    @Column({ name: 'destination', type: 'varchar', nullable: true })
    destination: string | null;

    // ── Customer ──────────────────────────────────────────────────────────────
    @Column({ name: 'customer_id', type: 'uuid', nullable: true })
    customerId: string | null;

    @Column({ name: 'customer_name', type: 'varchar', nullable: true })
    customerName: string;

    @Column({ name: 'customer_email', type: 'varchar', nullable: true })
    customerEmail: string;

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

    // ── Costing ───────────────────────────────────────────────────────────────
    @Column({ name: 'costing', type: 'jsonb', nullable: true })
    costing: BookingCostingSummary | null;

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

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}