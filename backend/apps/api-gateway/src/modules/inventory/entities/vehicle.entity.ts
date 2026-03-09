import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'vehicles', schema: 'inventory_schema' })
export class Vehicle {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'vehicle_code', unique: true })
    vehicleCode: string;

    @Column({ name: 'vehicle_type' })
    vehicleType: string;

    @Column({ nullable: true })
    brand: string;

    @Column({ nullable: true })
    model: string;

    @Column({ default: 4 })
    capacity: number;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
