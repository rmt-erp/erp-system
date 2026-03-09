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

    // Lead classification
    @Column({ type: 'enum', enum: LeadSource, default: LeadSource.WEBSITE })
    source: LeadSource;

    @Column({ type: 'enum', enum: LeadStatus, default: LeadStatus.NEW })
    status: LeadStatus;

    @Column({ type: 'enum', enum: LeadTemperature, default: LeadTemperature.WARM })
    temperature: LeadTemperature;

    // Travel inquiry details
    @Column({ nullable: true })
    destination: string;

    @Column({ name: 'package_interest', nullable: true })
    packageInterest: string;

    @Column({ name: 'travel_date_from', type: 'date', nullable: true })
    travelDateFrom: Date;

    @Column({ name: 'travel_date_to', type: 'date', nullable: true })
    travelDateTo: Date;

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
