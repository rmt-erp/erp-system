import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'booking_cancellations', schema: 'booking_schema' })
export class BookingCancellation {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'cancelled_by', type: 'uuid', nullable: true })
    cancelledBy: string;

    @Column({ nullable: true })
    reason: string;

    @Column({ name: 'cancellation_fee', type: 'decimal', precision: 12, scale: 2, default: 0 })
    cancellationFee: number;

    @Column({ name: 'refund_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    refundAmount: number;

    @Column({ default: 'pending' })
    status: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
