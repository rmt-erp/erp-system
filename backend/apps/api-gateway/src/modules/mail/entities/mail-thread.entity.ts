import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * One row per (sending mailbox, recipient list): the e-mail conversation we keep with that address.
 * MailService#send reads it so every later e-mail to the same address goes out as a reply inside the
 * SAME thread (same subject + In-Reply-To / References), and writes it after each successful send.
 *
 * `threadKey` is a hash of "<sender>|<sorted recipients>" — the readable columns are for humans only.
 * `messageIds` holds the Message-IDs of the thread, space-separated, oldest first (the first one is the
 * thread's root; the list is capped — see MailService).
 */
@Entity({ schema: 'auth_schema', name: 'mail_threads' })
@Index(['threadKey'], { unique: true })
export class MailThread {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'thread_key', type: 'varchar', length: 64 })
  threadKey: string;

  @Column({ name: 'sender_email', type: 'varchar', length: 255 })
  senderEmail: string;

  @Column({ name: 'recipient_emails', type: 'varchar', length: 1000 })
  recipientEmails: string;

  /** Subject of the first e-mail of the thread, without any "Re:" — every later e-mail reuses it. */
  @Column({ name: 'root_subject', type: 'varchar', length: 998 })
  rootSubject: string;

  @Column({ name: 'message_ids', type: 'text' })
  messageIds: string;

  @Column({ name: 'message_count', type: 'int', default: 1 })
  messageCount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}