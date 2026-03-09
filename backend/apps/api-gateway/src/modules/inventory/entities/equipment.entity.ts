import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'equipment', schema: 'inventory_schema' })
export class Equipment {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'equipment_code', unique: true })
    equipmentCode: string;

    @Column()
    name: string;

    @Column({ nullable: true })
    category: string;

    @Column({ name: 'total_quantity', default: 1 })
    totalQuantity: number;

    @Column({ name: 'available_quantity', default: 1 })
    availableQuantity: number;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
