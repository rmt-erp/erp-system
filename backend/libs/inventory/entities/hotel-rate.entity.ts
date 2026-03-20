import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'hotel_rates', schema: 'inventory_schema' })
export class HotelRate {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'room_id', type: 'uuid' })
    roomId: string;

    @Column({ name: 'rate_type', default: 'standard' })
    rateType: string;

    @Column({ type: 'decimal', precision: 12, scale: 2 })
    rate: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ name: 'valid_from', type: 'date' })
    validFrom: Date;

    @Column({ name: 'valid_to', type: 'date', nullable: true })
    validTo: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
