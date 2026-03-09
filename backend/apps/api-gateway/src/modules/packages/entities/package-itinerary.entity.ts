import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'package_itinerary', schema: 'package_schema' })
export class PackageItinerary {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'package_id', type: 'uuid' })
    packageId: string;

    @Column({ name: 'day_number' })
    dayNumber: number;

    @Column()
    title: string;

    @Column({ type: 'text' })
    description: string;

    @Column({ nullable: true })
    meals: string;

    @Column({ nullable: true })
    accommodation: string;

    @Column({ type: 'simple-array', nullable: true })
    highlights: string[];

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
