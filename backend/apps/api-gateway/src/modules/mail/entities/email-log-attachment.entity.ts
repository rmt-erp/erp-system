import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

/**
 * One real file that went out with a logged email (see EmailLog). The bytes are kept so the log can show
 * and re-download what was actually attached, and so a user can delete the file from the log later
 * (deleting removes the row — and the bytes with it — but never touches the email that was already sent).
 *
 * The signature image (an inline, Content-ID picture) is NOT stored here — only real attachments.
 */
@Entity({ schema: 'auth_schema', name: 'email_log_attachments' })
@Index(['emailLogId'])
export class EmailLogAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'email_log_id', type: 'uuid' })
  emailLogId: string;

  @Column({ type: 'varchar', length: 255 })
  filename: string;

  @Column({ name: 'content_type', type: 'varchar', length: 150, default: 'application/octet-stream' })
  contentType: string;

  @Column({ name: 'size_bytes', type: 'int', default: 0 })
  sizeBytes: number;

  @Column({ type: 'bytea', select: false })
  content: Buffer;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
