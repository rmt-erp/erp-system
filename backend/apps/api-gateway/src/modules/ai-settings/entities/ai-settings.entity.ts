import { Column, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Single-row table holding the office's own OpenAI/ChatGPT API credentials,
 * managed from Settings → AI Integration. There is exactly one row (see
 * AiSettingsService#getOrCreate) — this isn't a per-user setting, it's a
 * shared org-wide key used by every "Generate with AI" call across the app
 * (currently just the itinerary "Edit PDF" page).
 */
@Entity('ai_settings')
export class AiSettings {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Reserved for future multi-provider support — only 'openai' today. */
  @Column({ default: 'openai' })
  provider: string;

  /**
   * The office's own ChatGPT API key, stored as-is — this app has no
   * separate encryption-at-rest layer for any other secret either, so this
   * matches the existing trust boundary of the rest of the DB. NEVER
   * returned to the frontend in full: AiSettingsService#toPublic() always
   * masks it before it leaves the server.
   */
  @Column({ type: 'text', nullable: true })
  apiKey: string | null;

  /** Chat Completions model id, e.g. "gpt-4o-mini". Editable from the settings page. */
  @Column({ default: 'gpt-4o-mini' })
  model: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
