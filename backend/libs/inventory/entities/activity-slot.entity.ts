import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'activity_slots', schema: 'inventory_schema' })
export class ActivitySlot {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'activity_id', type: 'uuid' })
    activityId: string;

    @Column({ type: 'date' })
    date: Date;

    @Column({ name: 'start_time', type: 'time' })
    startTime: string;

    @Column({ name: 'end_time', type: 'time', nullable: true })
    endTime: string;

    @Column({ name: 'max_capacity', default: 10 })
    maxCapacity: number;

    @Column({ name: 'booked_count', default: 0 })
    bookedCount: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
