import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * Free-form event key, not a strict enum — new alert/reminder sources
 * (Phase 3 schedulers, "lead assigned", "quotation viewed", and anything
 * added later) just pass their own string here rather than requiring a
 * migration to extend a Postgres enum type every time one is added.
 */
export type InAppNotificationType =
  | 'lead_followup_due'
  | 'lead_followup_overdue'
  | 'quotation_expiring'
  | 'document_expiring'
  | 'lead_assigned'
  | 'quotation_viewed'
  | string;

@Entity({ name: 'notifications', schema: 'auth_schema' })
export class InAppNotification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar' })
  type: InAppNotificationType;

  @Column({ type: 'varchar' })
  title: string;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  /** Frontend route to deep-link to when the notification is clicked. */
  @Column({ type: 'varchar', nullable: true })
  link: string | null;

  @Index()
  @Column({ name: 'is_read', default: false })
  isRead: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}