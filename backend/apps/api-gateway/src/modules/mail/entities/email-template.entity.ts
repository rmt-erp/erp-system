import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';

/**
 * A reusable email template shown in the "Template" dropdown of the Send
 * Email modal (see SendEmailModal.tsx on the frontend). Selecting a
 * template overwrites the subject/body fields in the composer; the office
 * can still edit further before sending, and nothing here is touched by
 * that edit — templates are just starting points, not linked to what was
 * actually sent (see EmailLog for that).
 *
 * `category` scopes a template to a context (e.g. "itinerary") so the
 * itinerary Plan page only offers templates relevant to it, while still
 * allowing a generic ("general") template to show up everywhere.
 * `placeholders` documents the merge-fields the body supports (purely
 * informational — the frontend/backend format the body itself, this list
 * just powers a "insert placeholder" helper in the UI).
 */
@Entity({ schema: 'auth_schema', name: 'email_templates' })
export class EmailTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 60, default: 'general' })
  category: string;

  @Column({ type: 'varchar', length: 255 })
  subject: string;

  @Column({ name: 'body_html', type: 'text' })
  bodyHtml: string;

  /**
   * Which visual shell (header banner, accent color, footer) wraps this
   * template's bodyHtml at send time — see mail/utils/email-design.util.ts
   * for the available keys (classic, ocean, sunset, forest, slate). The
   * office only edits content in the compose modal; the design is applied
   * automatically based on the selected template.
   */
  @Column({ type: 'varchar', length: 30, default: 'classic' })
  design: string;

  /** Shown pre-selected in the template dropdown for its category. */
  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault: boolean;

  @Column({ name: 'placeholders', type: 'jsonb', default: () => "'[]'" })
  placeholders: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}