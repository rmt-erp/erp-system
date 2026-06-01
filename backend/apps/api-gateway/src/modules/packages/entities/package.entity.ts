import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export enum PackageStatus {
    DRAFT = 'draft',
    PENDING_APPROVAL = 'pending_approval',
    ACTIVE = 'active',
    INACTIVE = 'inactive',
    ARCHIVED = 'archived',
}

export enum PackageCategory {
    DOMESTIC = 'domestic',
    INTERNATIONAL = 'international',
    CRUISE = 'cruise',
    PILGRIMAGE = 'pilgrimage',
    ADVENTURE = 'adventure',
    HONEYMOON = 'honeymoon',
    FAMILY = 'family',
    CORPORATE = 'corporate',
}

@Entity({ name: 'packages', schema: 'package_schema' })
export class Package {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'package_code', unique: true })
    packageCode: string;

    @Column()
    name: string;

    @Column({ unique: true })
    slug: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ type: 'text', nullable: true })
    highlights: string;

    @Column({ type: 'enum', enum: PackageCategory, default: PackageCategory.DOMESTIC })
    category: PackageCategory;

    @Column({ name: 'destination_country' })
    destinationCountry: string;

    @Column({ name: 'destination_city', nullable: true })
    destinationCity: string;

    @Column({ default: 1 })
    nights: number;

    @Column({ default: 2 })
    days: number;

    @Column({ type: 'enum', enum: PackageStatus, default: PackageStatus.DRAFT })
    status: PackageStatus;

    @Column({ name: 'is_featured', default: false })
    isFeatured: boolean;

    @Column({ name: 'min_pax', default: 1 })
    minPax: number;

    @Column({ name: 'max_pax', default: 20 })
    maxPax: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
