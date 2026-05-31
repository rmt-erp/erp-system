import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'credit_notes', schema: 'booking_schema' })
export class CreditNote {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'credit_note_number', unique: true })
    creditNoteNumber: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'decimal', precision: 12, scale: 2 })
    amount: number;

    @Column({ nullable: true })
    reason: string;

    @Column({ default: 'active' })
    status: string;

    @Column({ name: 'used_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    usedAmount: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
