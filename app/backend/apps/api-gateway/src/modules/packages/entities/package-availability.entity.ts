import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'package_availability', schema: 'package_schema' })
export class PackageAvailability {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'package_id', type: 'uuid' })
    packageId: string;

    @Column({ name: 'start_date', type: 'date' })
    startDate: Date;

    @Column({ name: 'end_date', type: 'date' })
    endDate: Date;

    @Column({ name: 'slots_available', default: 10 })
    slotsAvailable: number;

    @Column({ name: 'min_booking', default: 1 })
    minBooking: number;

    @Column({ name: 'is_available', default: true })
    isAvailable: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
