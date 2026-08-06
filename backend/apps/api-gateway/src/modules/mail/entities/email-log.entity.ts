import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index,
} from 'typeorm';

export enum EmailLogStatus {
  SENT = 'sent',
  FAILED = 'failed',
}

/**
 * One row per send attempt from any "Send Email" action in the app (right
 * now: the itinerary Plan page's SendEmailModal). Written by
 * EmailLogService#record — always written, whether the underlying
 * MailService.send() succeeded or threw, so the "Sent Emails" page (see
 * Settings → Communications) is a complete record of what actually left
 * the building and what didn't.
 *
 * Recipient fields are denormalized snapshots (not FKs to Agent) since the
 * agent's email on file can change after the fact — this row should always
 * reflect exactly what the message actually said at send time.
 */
@Entity({ schema: 'auth_schema', name: 'email_logs' })
@Index(['status'])
@Index(['itineraryId'])
@Index(['createdAt'])
export class EmailLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Loose link back to the source record this email was about, if any. */
  @Column({ name: 'source_type', type: 'varchar', length: 40, default: 'itinerary' })
  sourceType: string;

  @Column({ name: 'itinerary_id', type: 'uuid', nullable: true })
  itineraryId: string | null;

  /** Snapshot — survives the itinerary being renamed/deleted later. */
  @Column({ name: 'source_title', type: 'varchar', length: 255, nullable: true })
  sourceTitle: string | null;

  @Column({ name: 'template_id', type: 'uuid', nullable: true })
  templateId: string | null;

  @Column({ name: 'template_name', type: 'varchar', length: 150, nullable: true })
  templateName: string | null;

  /** Design key the email shell was rendered with (see email-design.util.ts) — a snapshot, same reasoning as the other fields on this row. */
  @Column({ name: 'design', type: 'varchar', length: 30, default: 'classic' })
  design: string;

  @Column({ type: 'jsonb' })
  to: string[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  cc: string[];

  @Column({ name: 'reply_to', type: 'varchar', length: 255, nullable: true })
  replyTo: string | null;

  @Column({ type: 'varchar', length: 255 })
  subject: string;

  @Column({ name: 'body_html', type: 'text' })
  bodyHtml: string;

  @Column({ name: 'attachment_filename', type: 'varchar', length: 255, nullable: true })
  attachmentFilename: string | null;

  @Column({ type: 'enum', enum: EmailLogStatus })
  status: EmailLogStatus;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'sent_by_user_id', type: 'uuid', nullable: true })
  sentByUserId: string | null;

  @Column({ name: 'sent_by_name', type: 'varchar', length: 150, nullable: true })
  sentByName: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}