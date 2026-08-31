import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';

export enum LeadSource {
    WEBSITE = 'website',
    PHONE = 'phone',
    EMAIL = 'email',
    REFERRAL = 'referral',
    SOCIAL_MEDIA = 'social_media',
    WALK_IN = 'walk_in',
    AGENT = 'agent',
    OTHER = 'other',
}

export enum LeadStatus {
    NEW = 'new',
    CONTACTED = 'contacted',
    QUALIFIED = 'qualified',
    PROPOSAL_SENT = 'proposal_sent',
    NEGOTIATION = 'negotiation',
    WON = 'won',
    LOST = 'lost',
    DORMANT = 'dormant',
}

export enum LeadTemperature {
    HOT = 'hot',
    WARM = 'warm',
    COLD = 'cold',
}

@Entity({ name: 'leads', schema: 'crm_schema' })
export class Lead {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'lead_number', unique: true })
    leadNumber: string;

    // Contact information
    @Column({ name: 'first_name' })
    firstName: string;

    @Column({ name: 'last_name', nullable: true })
    lastName: string;

    @Column({ nullable: true })
    email: string;

    @Column({ nullable: true })
    phone: string;

    @Column({ name: 'alternate_phone', nullable: true })
    alternatePhone: string;

    // ── Zoho-style primary contact fields ──────────────────────────────────
    @Column({ name: 'company_name', type: 'varchar', nullable: true })
    companyName: string | null;

    @Column({ type: 'varchar', nullable: true })
    nationality: string | null;

    @Column({ name: 'preferred_language', type: 'varchar', nullable: true })
    preferredLanguage: string | null;

    /** Free-text: 'call' | 'email' | 'whatsapp' — kept as varchar, validated in the DTO. */
    @Column({ name: 'preferred_contact_method', type: 'varchar', nullable: true })
    preferredContactMethod: string | null;

    @Column({ type: 'varchar', nullable: true })
    address: string | null;

    @Column({ type: 'varchar', nullable: true })
    city: string | null;

    @Column({ type: 'varchar', nullable: true })
    country: string | null;

    // Lead classification
    //
    // @deprecated — kept only for backward compatibility with existing
    // filters/badges/reports that still key off this fixed enum. New code
    // should read/write sourceId + sourceName below. LeadsService keeps
    // this in sync (best-effort name match, falling back to OTHER) whenever
    // sourceId changes, so old filter dropdowns keep working unmodified.
    @Column({ type: 'enum', enum: LeadSource, default: LeadSource.WEBSITE })
    source: LeadSource;

    // ── Dynamic lead source ──────────────────────────────────────────────────
    // Replaces the fixed enum above as the source of truth. Points at a
    // user-manageable crm_schema.lead_sources row (see LeadSourcesService /
    // the "Manage Lead Sources" page). `sourceName` is a denormalized
    // snapshot — same "survives the source changing name later" pattern
    // already used for `destination` (see comment below) — so historical
    // leads keep displaying the name they were created with even if the
    // lead source is later renamed or deactivated.
        @Column({ name: 'source_id', type: 'uuid', nullable: true })
    sourceId: string | null;

    // Explicit `type: 'varchar'` is required here — the column has no
    // designated type and TypeORM falls back to reflect-metadata's
    // `design:type`, which TypeScript reports as `Object` (not `String`)
    // for any union type like `string | null`. Without this, migrations
    // fail with "DataTypeNotSupportedError: Data type Object...".
    @Column({ name: 'source_name', type: 'varchar', nullable: true })
    sourceName: string | null;

    // ── Agent (shown when the selected lead source is the "Agent" source) ──
    @Column({ name: 'agent_id', type: 'uuid', nullable: true })
    agentId: string | null;

    // Same fix as `sourceName` above — explicit type avoids the
    // reflect-metadata "Object" inference on a `string | null` field.
    @Column({ name: 'agent_name', type: 'varchar', nullable: true })
    agentName: string | null;

    @Column({ type: 'enum', enum: LeadStatus, default: LeadStatus.NEW })
    status: LeadStatus;

    @Column({ type: 'enum', enum: LeadTemperature, default: LeadTemperature.WARM })
    temperature: LeadTemperature;

    // Travel inquiry details
    //
    // These four columns are no longer directly editable from the Lead
    // form — they're denormalized snapshots kept in sync from the linked
    // Itinerary (see `itineraryId` below) by LeadsService#syncFromItinerary,
    // the same "snapshot survives the source changing name later" pattern
    // EmailLog uses for its recipient fields. They stay as real columns
    // (rather than being computed on every read) so existing search/sort/
    // filter/Kanban code — which all queries against lead.destination —
    // keeps working unchanged.
    @Column({ nullable: true })
    destination: string;

    @Column({ name: 'package_interest', nullable: true })
    packageInterest: string;

    @Column({ name: 'travel_date_from', type: 'date', nullable: true })
    travelDateFrom: Date;

    @Column({ name: 'travel_date_to', type: 'date', nullable: true })
    travelDateTo: Date;

    // ── Linked itinerary ─────────────────────────────────────────────────────
    // Replaces free-text destination/package/travel-date entry on lead
    // creation: the office now searches and links an existing (user-created)
    // Itinerary instead, and the fields above are pulled from it. Mirrors
    // the reverse link already on Itinerary (Itinerary.leadId) — both sides
    // are kept in sync by LeadsService so either record can navigate to the
    // other. Nullable — a lead never requires an itinerary to exist.
    @Column({ name: 'itinerary_id', type: 'uuid', nullable: true })
    itineraryId: string | null;

    @Column({ name: 'adults_count', default: 1 })
    adultsCount: number;

    @Column({ name: 'children_count', default: 0 })
    childrenCount: number;

    @Column({ name: 'infants_count', default: 0 })
    infantsCount: number;

    @Column({ name: 'budget_min', type: 'decimal', precision: 12, scale: 2, nullable: true })
    budgetMin: number;

    @Column({ name: 'budget_max', type: 'decimal', precision: 12, scale: 2, nullable: true })
    budgetMax: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ name: 'special_requirements', type: 'text', nullable: true })
    specialRequirements: string;

    // Assignment
    @Column({ name: 'assigned_to', type: 'uuid', nullable: true })
    assignedTo: string;

    @Column({ name: 'assigned_at', type: 'timestamptz', nullable: true })
    assignedAt: Date;

    // Follow-up
    @Column({ name: 'next_follow_up_date', type: 'date', nullable: true })
    nextFollowUpDate: Date;

    @Column({ name: 'last_contacted_at', type: 'timestamptz', nullable: true })
    lastContactedAt: Date;

    // Conversion
    @Column({ name: 'converted_to_customer_id', type: 'uuid', nullable: true })
    convertedToCustomerId: string;

    @Column({ name: 'converted_at', type: 'timestamptz', nullable: true })
    convertedAt: Date;

    @Column({ name: 'lost_reason', type: 'text', nullable: true })
    lostReason: string;

    @Column({ name: 'lost_at', type: 'timestamptz', nullable: true })
    lostAt: Date;

    // Metadata
    @Column({ type: 'text', nullable: true })
    notes: string;

    @Column({ type: 'varchar', array: true, nullable: true })
    tags: string[];

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}