import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'documents', schema: 'document_schema' })
export class Document {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'document_number', unique: true })
    documentNumber: string;

    @Column({ name: 'document_type' })
    documentType: string;

    @Column()
    title: string;

    @Column({ name: 'file_path', type: 'text', nullable: true })
    filePath: string;

    @Column({ name: 'related_entity', nullable: true })
    relatedEntity: string;

    @Column({ name: 'related_id', type: 'uuid', nullable: true })
    relatedId: string;

    @Column({ default: 'draft' })
    status: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
