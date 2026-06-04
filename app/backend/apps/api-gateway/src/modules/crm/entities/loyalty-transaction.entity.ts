import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
} from 'typeorm';

@Entity({ name: 'loyalty_transactions', schema: 'crm_schema' })
export class LoyaltyTransaction {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'customer_id', type: 'uuid' })
    customerId: string;

    @Column({ name: 'transaction_type' })
    transactionType: string;

    @Column()
    points: number;

    @Column({ name: 'booking_id', type: 'uuid', nullable: true })
    bookingId: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ name: 'balance_after' })
    balanceAfter: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
