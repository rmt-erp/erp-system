import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'package_images', schema: 'package_schema' })
export class PackageImage {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'package_id', type: 'uuid' })
    packageId: string;

    @Column({ name: 'image_url', type: 'text' })
    imageUrl: string;

    @Column({ nullable: true })
    caption: string;

    @Column({ name: 'is_primary', default: false })
    isPrimary: boolean;

    @Column({ default: 0 })
    sequence: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
