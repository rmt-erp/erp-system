import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'booking_rooms', schema: 'booking_schema' })
export class BookingRoom {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'room_type' })
    roomType: string;

    @Column({ name: 'room_count', default: 1 })
    roomCount: number;

    @Column({ name: 'adults_per_room', default: 2 })
    adultsPerRoom: number;

    @Column({ name: 'children_per_room', default: 0 })
    childrenPerRoom: number;

    @Column({ name: 'special_requests', type: 'text', nullable: true })
    specialRequests: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
