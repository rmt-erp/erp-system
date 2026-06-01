import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { Customer } from './customer.entity';

@Entity({ name: 'customer_documents', schema: 'crm_schema' })
export class CustomerDocument {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'customer_id', type: 'uuid' })
    customerId: string;

    @Column({ name: 'document_type' })
    documentType: string;

    @Column({ name: 'document_name' })
    documentName: string;

    @Column({ name: 'file_path', type: 'text' })
    filePath: string;

    @Column({ name: 'file_size', nullable: true })
    fileSize: number;

    @Column({ name: 'mime_type', nullable: true })
    mimeType: string;

    @Column({ name: 'expiry_date', type: 'date', nullable: true })
    expiryDate: Date;

    @Column({ name: 'uploaded_by', type: 'uuid', nullable: true })
    uploadedBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @ManyToOne(() => Customer,(customer: any) => customer.documents)
    @JoinColumn({ name: 'customer_id' })
    customer: Customer;
}
