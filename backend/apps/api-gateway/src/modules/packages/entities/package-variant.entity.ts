import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'package_variants', schema: 'package_schema' })
export class PackageVariant {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'package_id', type: 'uuid' })
    packageId: string;

    @Column()
    name: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ name: 'room_type', nullable: true })
    roomType: string;

    @Column({ name: 'meal_plan', nullable: true })
    mealPlan: string;

    @Column({ name: 'is_default', default: false })
    isDefault: boolean;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
