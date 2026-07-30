import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiSettings } from './entities/ai-settings.entity';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

export interface PublicAiSettings {
  provider: string;
  model: string;
  hasApiKey: boolean;
  /** e.g. "sk-••••••••••••ab12" — enough to recognize the key, never enough to reuse it. */
  maskedApiKey: string | null;
  updatedAt: Date | null;
}

function maskKey(key: string): string {
  if (key.length <= 8) return '•'.repeat(key.length);
  const head = key.slice(0, 3);
  const tail = key.slice(-4);
  return `${head}${'•'.repeat(Math.max(4, key.length - head.length - tail.length))}${tail}`;
}

@Injectable()
export class AiSettingsService {
  constructor(
    @InjectRepository(AiSettings)
    private readonly repo: Repository<AiSettings>,
  ) {}

  /**
   * There is always exactly one settings row. Created lazily on first read
   * or write rather than via a migration/seed, so this module needs zero
   * setup beyond registering the entity.
   */
  private async getOrCreate(): Promise<AiSettings> {
    const [existing] = await this.repo.find({ take: 1 });
    if (existing) return existing;
    return this.repo.save(this.repo.create({ provider: 'openai', model: 'gpt-4o-mini', apiKey: null }));
  }

  private toPublic(row: AiSettings): PublicAiSettings {
    return {
      provider: row.provider,
      model: row.model,
      hasApiKey: !!row.apiKey,
      maskedApiKey: row.apiKey ? maskKey(row.apiKey) : null,
      updatedAt: row.updatedAt ?? null,
    };
  }

  async getPublicSettings(): Promise<PublicAiSettings> {
    return this.toPublic(await this.getOrCreate());
  }

  async update(dto: UpdateAiSettingsDto): Promise<PublicAiSettings> {
    const row = await this.getOrCreate();
    if (dto.apiKey !== undefined) row.apiKey = dto.apiKey.trim() || null;
    if (dto.model !== undefined && dto.model.trim()) row.model = dto.model.trim();
    await this.repo.save(row);
    return this.toPublic(row);
  }

  async clearApiKey(): Promise<PublicAiSettings> {
    const row = await this.getOrCreate();
    row.apiKey = null;
    await this.repo.save(row);
    return this.toPublic(row);
  }

  /**
   * Raw, unmasked key + model for internal server-side callers only (e.g.
   * ItineraryAiService before it calls the OpenAI API). Never expose this
   * value over HTTP — use getPublicSettings()/toPublic() for anything that
   * reaches the frontend.
   */
  async getCredentials(): Promise<{ apiKey: string; model: string } | null> {
    const row = await this.getOrCreate();
    if (!row.apiKey) return null;
    return { apiKey: row.apiKey, model: row.model || 'gpt-4o-mini' };
  }
}
