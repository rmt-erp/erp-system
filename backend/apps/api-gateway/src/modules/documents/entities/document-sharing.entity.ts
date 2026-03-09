import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'document_sharing', schema: 'document_schema' })
export class DocumentSharing {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'document_id', type: 'uuid' })
    documentId: string;

    @Column({ name: 'shared_with_email', nullable: true })
    sharedWithEmail: string;

    @Column({ name: 'share_link', type: 'text', nullable: true })
    shareLink: string;

    @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
    expiresAt: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
