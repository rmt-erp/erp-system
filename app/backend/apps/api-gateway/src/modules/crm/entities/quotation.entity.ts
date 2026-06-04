import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
} from 'typeorm';
import { QuotationItem } from './quotation-item.entity';

export enum QuotationStatus {
    DRAFT = 'draft',
    SENT = 'sent',
    VIEWED = 'viewed',
    ACCEPTED = 'accepted',
    REJECTED = 'rejected',
    EXPIRED = 'expired',
    CONVERTED = 'converted',
}

@Entity({ name: 'quotations', schema: 'crm_schema' })
export class Quotation {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'quotation_number', unique: true })
    quotationNumber: string;

    @Column({ name: 'customer_id', type: 'uuid', nullable: true })
    customerId: string;

    @Column({ name: 'lead_id', type: 'uuid', nullable: true })
    leadId: string;

    @Column({ name: 'package_id', type: 'uuid', nullable: true })
    packageId: string;

    @Column({ name: 'valid_from', type: 'date' })
    validFrom: Date;

    @Column({ name: 'valid_till', type: 'date' })
    validTill: Date;

    // Travelers
    @Column({ name: 'adults_count', default: 1 })
    adultsCount: number;

    @Column({ name: 'children_count', default: 0 })
    childrenCount: number;

    @Column({ name: 'infants_count', default: 0 })
    infantsCount: number;

    // Pricing
    @Column({ name: 'base_amount', type: 'decimal', precision: 12, scale: 2 })
    baseAmount: number;

    @Column({ name: 'discount_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    discountAmount: number;

    @Column({ name: 'tax_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    taxAmount: number;

    @Column({ name: 'total_amount', type: 'decimal', precision: 12, scale: 2 })
    totalAmount: number;

    @Column({ default: 'USD' })
    currency: string;

    // Status
    @Column({ type: 'enum', enum: QuotationStatus, default: QuotationStatus.DRAFT })
    status: QuotationStatus;

    @Column({ default: 1 })
    version: number;

    @Column({ name: 'parent_quotation_id', type: 'uuid', nullable: true })
    parentQuotationId: string;

    // Terms
    @Column({ name: 'terms_and_conditions', type: 'text', nullable: true })
    termsAndConditions: string;

    @Column({ type: 'text', nullable: true })
    notes: string;

    // Tracking
    @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
    sentAt: Date;

    @Column({ name: 'viewed_at', type: 'timestamptz', nullable: true })
    viewedAt: Date;

    @Column({ name: 'responded_at', type: 'timestamptz', nullable: true })
    respondedAt: Date;

    // Conversion
    @Column({ name: 'converted_to_booking_id', type: 'uuid', nullable: true })
    convertedToBookingId: string;

    @Column({ name: 'converted_at', type: 'timestamptz', nullable: true })
    convertedAt: Date;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;

    // Relations
    @OneToMany(() => QuotationItem,(item: any) => item.quotation)
    items: QuotationItem[];
}
