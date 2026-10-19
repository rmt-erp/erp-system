import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * One row per user who has uploaded an email signature image (Profile → Email Signature).
 *
 * Like UserGmailCredential, `userId` is a plain string (the id off `@CurrentUser()`) with no FK — the
 * `users` table lives in the `@app/auth` library, which this module does not import.
 *
 * `filePath` is the image's path relative to the server's `uploads` folder. It is never sent to the
 * browser: the image is only handed out through the authenticated GET mail-settings/signature/image
 * route, and (later) attached to outgoing mail by the server itself.
 *
 * `width` / `height` are the image's pixel size, read from the file when it is uploaded, so an email can
 * render it at a sensible size (Outlook ignores CSS max-width on images).
 */
@Entity('user_email_signatures')
export class UserEmailSignature {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'file_path', type: 'text' })
  filePath: string;

  /** The name the file had on the user's computer — display only. */
  @Column({ name: 'file_name' })
  fileName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 50 })
  mimeType: string;

  @Column({ name: 'file_size', type: 'int' })
  fileSize: number;

  @Column({ type: 'int', nullable: true })
  width: number | null;

  @Column({ type: 'int', nullable: true })
  height: number | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}