import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'hotel_rooms', schema: 'inventory_schema' })
export class HotelRoom {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'hotel_id', type: 'uuid' })
    hotelId: string;

    @Column({ name: 'room_type' })
    roomType: string;

    @Column({ name: 'max_occupancy', default: 2 })
    maxOccupancy: number;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
