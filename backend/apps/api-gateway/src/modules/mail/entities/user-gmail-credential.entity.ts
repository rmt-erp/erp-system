import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * One row per user who has connected their own Gmail account as the "From"
 * address for outbound mail (Itinerary "Send Email", Booking "Send Email",
 * etc). Unlike AiSettings (ai-settings.entity.ts — a single shared org-wide
 * row), this is genuinely per-user: `userId` is unique, and MailService only
 * ever sends AS this row's `gmailAddress`, authenticated with `appPassword`,
 * for the user who is currently sending.
 *
 * `userId` is a plain string (the id off `RequestUser`/`@CurrentUser()`) with
 * no FK constraint — the `users` table itself lives in the `@app/auth`
 * shared library, which isn't reachable from this module. TypeORM doesn't
 * need the FK to join correctly; it just means deleting a user elsewhere
 * won't cascade-delete this row automatically (harmless orphan row, same
 * trade-off already accepted by anything else in this app that stores a bare
 * `userId`/`sentByUserId` string, e.g. EmailLog).
 *
 * `appPassword` is a Gmail *App Password* (Google Account → Security → App
 * Passwords) — a 16-character credential scoped to SMTP access only, NOT the
 * user's real Gmail account password. Gmail requires this (with 2-Step
 * Verification on) for any third-party SMTP client; a user's normal login
 * password will not work here.
 *
 * Stored as-is, matching this app's existing trust boundary for this class
 * of secret (see AiSettings.apiKey's doc comment — same reasoning). NEVER
 * returned to the frontend in full — UserGmailCredentialService always
 * strips it before anything leaves the server (see toPublic()).
 */
@Entity('user_gmail_credentials')
export class UserGmailCredential {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column()
  userId: string;

  /** The user's own Gmail address — this is what recipients see as "From". */
  @Column()
  gmailAddress: string;

  /** 16-character Gmail App Password, spaces stripped before storage. */
  @Column({ type: 'text' })
  appPassword: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
