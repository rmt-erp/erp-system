import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export enum BookingStatus {
    TENTATIVE = 'tentative',
    CONFIRMED = 'confirmed',
    PARTIALLY_PAID = 'partially_paid',
    FULLY_PAID = 'fully_paid',
    IN_PROGRESS = 'in_progress',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
}

@Entity({ name: 'bookings', schema: 'booking_schema' })
export class Booking {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_number', unique: true })
    bookingNumber: string;

    @Column({ name: 'customer_id', type: 'uuid', nullable: true })
    customerId: string;

    @Column({ name: 'package_id', type: 'uuid', nullable: true })
    packageId: string;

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

    @Column({ name: 'total_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    totalAmount: number;

    @Column({ name: 'paid_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    paidAmount: number;

    @Column({ name: 'balance_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    balanceAmount: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.TENTATIVE })
    status: BookingStatus;

    @Column({ type: 'text', nullable: true })
    notes: string;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
