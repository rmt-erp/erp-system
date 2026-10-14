import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export enum VoucherType {
    HOTEL = 'hotel',
    TRANSFER = 'transfer',
}

export enum VoucherStatus {
    GENERATED = 'generated',
    SENT = 'sent',
    CANCELLED = 'cancelled',
}

/** Frozen data the voucher was built from — enough to re-render the PDF unchanged later. */
export interface HotelVoucherDetails {
    vendorName: string;
    checkIn: string | null;
    checkOut: string | null;
    nights: number | null;
    rooms: { roomTypeName: string; occupants: string[] }[];
    notes?: string | null;
    /** Meal plan / package picked for the stay (e.g. "AP Package"). Absent on vouchers issued before the Service Order layout. */
    mealPlan?: string | null;
}

export interface TransferVoucherDetails {
    vendorName: string;
    serviceName: string | null;
    vehicleTypeName: string | null;
    date: string | null;
    dayNumber: number | null;
    pax: number | null;
    notes?: string | null;
}

/**
 * A hotel or transfer voucher generated from the booking's frozen
 * itinerarySnapshot. Vouchers are immutable snapshots at generation time —
 * regenerating creates a fresh row rather than mutating an old one, so a
 * previously-sent voucher never silently changes underneath the supplier.
 */
@Entity({ name: 'booking_vouchers', schema: 'booking_schema' })
export class BookingVoucher {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'voucher_number', unique: true })
    voucherNumber: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'voucher_type', type: 'enum', enum: VoucherType })
    voucherType: VoucherType;

    /** Vendor id + day this voucher was generated for, so re-generate can find/replace it. */
    @Column({ name: 'vendor_id', type: 'uuid', nullable: true })
    vendorId: string | null;

    @Column({ name: 'day_number', type: 'int', nullable: true })
    dayNumber: number | null;

    @Column({ type: 'jsonb' })
    details: HotelVoucherDetails | TransferVoucherDetails;

    @Column({ type: 'enum', enum: VoucherStatus, default: VoucherStatus.GENERATED })
    status: VoucherStatus;

    /** Cached rendered HTML so the downloaded PDF always matches what was last generated. */
    @Column({ name: 'pdf_html', type: 'text', nullable: true })
    pdfHtml: string | null;

    @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
    sentAt: Date | null;

    @Column({ name: 'generated_by', type: 'uuid', nullable: true })
    generatedBy: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}