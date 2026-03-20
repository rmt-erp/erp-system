import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'hotel_inventory', schema: 'inventory_schema' })
export class HotelInventory {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'room_id', type: 'uuid' })
    roomId: string;

    @Column({ type: 'date' })
    date: Date;

    @Column({ name: 'available_count', default: 0 })
    availableCount: number;

    @Column({ name: 'booked_count', default: 0 })
    bookedCount: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
