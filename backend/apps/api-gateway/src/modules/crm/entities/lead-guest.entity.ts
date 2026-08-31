import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { Lead } from './lead.entity';

export enum GuestGender {
    MALE = 'male',
    FEMALE = 'female',
    OTHER = 'other',
    PREFER_NOT_TO_SAY = 'prefer_not_to_say',
}

export enum GuestRelationship {
    SELF = 'self',
    SPOUSE = 'spouse',
    CHILD = 'child',
    COLLEAGUE = 'colleague',
    FRIEND = 'friend',
    OTHER = 'other',
}

export enum GuestVisaStatus {
    REQUIRED = 'required',
    NOT_REQUIRED = 'not_required',
    IN_PROCESS = 'in_process',
    APPROVED = 'approved',
}

export enum GuestRoomSharingPreference {
    SINGLE = 'single',
    DOUBLE = 'double',
    TWIN = 'twin',
    TRIPLE = 'triple',
}

/**
 * One row per pax (adult/child/infant) attached to a Lead — the Zoho-style
 * "For each guest" section of the Lead creation form. Deleted automatically
 * (ON DELETE CASCADE) when the parent Lead is removed.
 */
@Entity({ name: 'lead_guests', schema: 'crm_schema' })
export class LeadGuest {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'lead_id', type: 'uuid' })
    leadId: string;

    @ManyToOne(() => Lead, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'lead_id' })
    lead: Lead;

    @Column({ name: 'full_name' })
    fullName: string;

    @Column({ name: 'date_of_birth', type: 'date', nullable: true })
    dateOfBirth: Date | null;

    @Column({ type: 'enum', enum: GuestGender, nullable: true })
    gender: GuestGender | null;

    @Column({ type: 'enum', enum: GuestRelationship, nullable: true })
    relationship: GuestRelationship | null;

    // Explicit `type: 'varchar'` is required on every nullable string column
    // below — without it TypeORM falls back to reflect-metadata's
    // `design:type`, which TypeScript reports as `Object` (not `String`)
    // for a union type like `string | null`, and migrations fail with
    // "DataTypeNotSupportedError: Data type Object...". Same fix already
    // applied on Lead.sourceName/agentName — see comments there.
    @Column({ type: 'varchar', nullable: true })
    nationality: string | null;

    @Column({ name: 'passport_number', type: 'varchar', nullable: true })
    passportNumber: string | null;

    @Column({ name: 'passport_expiry_date', type: 'date', nullable: true })
    passportExpiryDate: Date | null;

    @Column({ name: 'passport_scan_url', type: 'varchar', nullable: true })
    passportScanUrl: string | null;

    @Column({ name: 'visa_status', type: 'enum', enum: GuestVisaStatus, nullable: true })
    visaStatus: GuestVisaStatus | null;

    @Column({ name: 'dietary_preference', type: 'varchar', nullable: true })
    dietaryPreference: string | null;

    @Column({ name: 'medical_condition', type: 'text', nullable: true })
    medicalCondition: string | null;

    @Column({ name: 'room_sharing_preference', type: 'enum', enum: GuestRoomSharingPreference, nullable: true })
    roomSharingPreference: GuestRoomSharingPreference | null;

    /** Free text — e.g. the name of the other guest they're sharing a room with. */
    @Column({ name: 'room_sharing_with', type: 'varchar', nullable: true })
    roomSharingWith: string | null;

    @Column({ name: 'frequent_flyer_number', type: 'varchar', nullable: true })
    frequentFlyerNumber: string | null;

    @Column({ name: 'sort_order', default: 0 })
    sortOrder: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}