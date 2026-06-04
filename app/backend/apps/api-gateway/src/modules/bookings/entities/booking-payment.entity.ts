import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'booking_payments', schema: 'booking_schema' })
export class BookingPayment {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'payment_number', unique: true })
    paymentNumber: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'decimal', precision: 12, scale: 2 })
    amount: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ name: 'payment_method' })
    paymentMethod: string;

    @Column({ name: 'payment_date', type: 'date' })
    paymentDate: Date;

    @Column({ default: 'completed' })
    status: string;

    @Column({ name: 'reference_number', nullable: true })
    referenceNumber: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
