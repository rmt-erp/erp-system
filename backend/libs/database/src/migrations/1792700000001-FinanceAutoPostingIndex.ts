import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 2A — guarantees one live journal entry per originating record
 * (a booking payment can never be posted twice, even under concurrent requests).
 * Reversed originals and reversal entries are excluded so a record can be
 * re-posted after its entry was reversed. Purely additive.
 */
export class FinanceAutoPostingIndex1792700000001 implements MigrationInterface {
  name = 'FinanceAutoPostingIndex1792700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_finance_journal_entries_live_source"
         ON "finance_schema"."journal_entries" ("source_type", "source_id")
       WHERE "source_type" IS NOT NULL
         AND "source_id" IS NOT NULL
         AND "status" <> 'reversed'
         AND "reversal_of_id" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "finance_schema"."UQ_finance_journal_entries_live_source"`);
  }
}
