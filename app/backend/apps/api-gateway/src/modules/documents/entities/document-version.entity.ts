import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'document_versions', schema: 'document_schema' })
export class DocumentVersion {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'document_id', type: 'uuid' })
    documentId: string;

    @Column({ name: 'version_number' })
    versionNumber: number;

    @Column({ name: 'file_path', type: 'text' })
    filePath: string;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
