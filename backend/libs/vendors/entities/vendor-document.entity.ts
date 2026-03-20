import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'vendor_documents', schema: 'vendor_schema' })
export class VendorDocument {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'vendor_id', type: 'uuid' })
    vendorId: string;

    @Column({ name: 'document_type' })
    documentType: string;

    @Column({ name: 'document_name' })
    documentName: string;

    @Column({ name: 'file_path', type: 'text' })
    filePath: string;

    @Column({ name: 'expiry_date', type: 'date', nullable: true })
    expiryDate: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
