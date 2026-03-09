import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'hotels', schema: 'inventory_schema' })
export class Hotel {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'hotel_code', unique: true })
    hotelCode: string;

    @Column()
    name: string;

    @Column({ name: 'star_rating', default: 3 })
    starRating: number;

    @Column({ nullable: true })
    country: string;

    @Column({ nullable: true })
    city: string;

    @Column({ type: 'text', nullable: true })
    address: string;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
