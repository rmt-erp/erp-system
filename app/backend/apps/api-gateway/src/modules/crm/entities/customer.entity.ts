import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
} from 'typeorm';
import { CustomerFamilyMember } from './customer-family-member.entity';
import { CustomerDocument } from './customer-document.entity';

export enum CustomerSegment {
    VIP = 'vip',
    PREMIUM = 'premium',
    REGULAR = 'regular',
    FIRST_TIME = 'first_time',
    INACTIVE = 'inactive',
    CORPORATE = 'corporate',
}

export enum LoyaltyTier {
    BRONZE = 'bronze',
    SILVER = 'silver',
    GOLD = 'gold',
    PLATINUM = 'platinum',
}

@Entity({ name: 'customers', schema: 'crm_schema' })
export class Customer {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'customer_number', unique: true })
    customerNumber: string;

    // Personal information
    @Column({ nullable: true })
    title: string;

    @Column({ name: 'first_name' })
    firstName: string;

    @Column({ name: 'last_name' })
    lastName: string;

    @Column()
    email: string;

    @Column()
    phone: string;

    @Column({ name: 'alternate_phone', nullable: true })
    alternatePhone: string;

    @Column({ name: 'date_of_birth', type: 'date', nullable: true })
    dateOfBirth: Date;

    @Column({ nullable: true })
    gender: string;

    @Column({ nullable: true })
    nationality: string;

    // Address
    @Column({ name: 'address_line1', nullable: true })
    addressLine1: string;

    @Column({ name: 'address_line2', nullable: true })
    addressLine2: string;

    @Column({ nullable: true })
    city: string;

    @Column({ nullable: true })
    state: string;

    @Column({ nullable: true })
    country: string;

    @Column({ name: 'postal_code', nullable: true })
    postalCode: string;

    // Passport details
    @Column({ name: 'passport_number', nullable: true })
    passportNumber: string;

    @Column({ name: 'passport_issue_date', type: 'date', nullable: true })
    passportIssueDate: Date;

    @Column({ name: 'passport_expiry_date', type: 'date', nullable: true })
    passportExpiryDate: Date;

    @Column({ name: 'passport_issue_country', nullable: true })
    passportIssueCountry: string;

    // Segmentation
    @Column({ type: 'enum', enum: CustomerSegment, default: CustomerSegment.FIRST_TIME })
    segment: CustomerSegment;

    @Column({ name: 'loyalty_tier', type: 'enum', enum: LoyaltyTier, default: LoyaltyTier.BRONZE })
    loyaltyTier: LoyaltyTier;

    @Column({ name: 'loyalty_points', default: 0 })
    loyaltyPoints: number;

    // Statistics
    @Column({ name: 'total_bookings', default: 0 })
    totalBookings: number;

    @Column({ name: 'lifetime_value', type: 'decimal', precision: 12, scale: 2, default: 0 })
    lifetimeValue: number;

    @Column({ name: 'last_booking_date', type: 'date', nullable: true })
    lastBookingDate: Date;

    // Emergency contact
    @Column({ name: 'emergency_contact_name', nullable: true })
    emergencyContactName: string;

    @Column({ name: 'emergency_contact_phone', nullable: true })
    emergencyContactPhone: string;

    @Column({ name: 'emergency_contact_relation', nullable: true })
    emergencyContactRelation: string;

    // Preferences
    @Column({ name: 'preferred_destinations', type: 'text', array: true, nullable: true })
    preferredDestinations: string[];

    @Column({ name: 'dietary_requirements', type: 'text', nullable: true })
    dietaryRequirements: string;

    @Column({ name: 'special_needs', type: 'text', nullable: true })
    specialNeeds: string;

    @Column({ name: 'communication_preference', default: 'email' })
    communicationPreference: string;

    // Status
    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @Column({ name: 'converted_from_lead_id', type: 'uuid', nullable: true })
    convertedFromLeadId: string;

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

    // Relations
    @OneToMany(() => CustomerFamilyMember,(member: any) => member.customer)
    familyMembers: CustomerFamilyMember[];

    @OneToMany(() => CustomerDocument,(doc: any) => doc.customer)
    documents: CustomerDocument[];
}
