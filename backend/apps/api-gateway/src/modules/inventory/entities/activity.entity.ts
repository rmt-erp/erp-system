import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'activities', schema: 'inventory_schema' })
export class Activity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'activity_code', unique: true })
    activityCode: string;

    @Column()
    name: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ nullable: true })
    category: string;

    @Column({ nullable: true })
    location: string;

    @Column({ name: 'duration_hours', type: 'decimal', precision: 4, scale: 2, nullable: true })
    durationHours: number;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
