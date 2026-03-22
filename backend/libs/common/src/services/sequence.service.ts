import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Production-safe sequence generator backed by PostgreSQL sequences.
 *
 * Each prefix gets its own PostgreSQL sequence, so sequences are:
 * - Persistent across restarts
 * - Safe under concurrent requests
 * - Safe across multiple app instances
 *
 * Format: {PREFIX}{YY}{MM}{NNNNN}  e.g. BK260300001
 */
@Injectable()
export class SequenceService {
  private readonly logger = new Logger(SequenceService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getNextSequence(prefix: string): Promise<string> {
    const date = new Date();
    const yy = date.getFullYear().toString().slice(-2);
    const mm = (date.getMonth() + 1).toString().padStart(2, '0');
    const seqName = `seq_${prefix.toLowerCase()}_${yy}${mm}`;

    // Create sequence if it doesn't exist (idempotent)
    await this.dataSource.query(
      `CREATE SEQUENCE IF NOT EXISTS ${seqName} START 1 INCREMENT 1`,
    );

    const result = await this.dataSource.query(
      `SELECT nextval('${seqName}') AS val`,
    );

    const val = parseInt(result[0].val, 10);
    const padded = val.toString().padStart(5, '0');
    return `${prefix}${yy}${mm}${padded}`;
  }
}

/**
 * Standalone function kept for backward compatibility.
 * Falls back to in-memory for contexts outside NestJS DI (e.g. tests).
 * Prefer injecting SequenceService directly in production code.
 *
 * @deprecated Inject SequenceService instead
 */
const _fallbackSequences: Record<string, number> = {};

export async function generateSequenceNumber(prefix: string): Promise<string> {
  const date = new Date();
  const yy = date.getFullYear().toString().slice(-2);
  const mm = (date.getMonth() + 1).toString().padStart(2, '0');
  const key = `${prefix}${yy}${mm}`;
  _fallbackSequences[key] = (_fallbackSequences[key] ?? 0) + 1;
  return `${key}${_fallbackSequences[key].toString().padStart(5, '0')}`;
}
