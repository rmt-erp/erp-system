import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales — amendment verification.
 *
 * Adds nullable columns to booking_schema.extra_sale_amendments for the edited extra sale that waits for the Super
 * Admin's verification. No existing column or row is changed. Safe to run more than once.
 * Run it BEFORE restarting the backend.
 */
export class AddExtraSaleAmendmentVerification1797100000000 implements MigrationInterface {
  name = 'AddExtraSaleAmendmentVerification1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sale_amendments"
        ADD COLUMN IF NOT EXISTS "proposed" jsonb,
        ADD COLUMN IF NOT EXISTS "submitted_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "submitted_by" uuid,
        ADD COLUMN IF NOT EXISTS "submitted_by_name" character varying(255),
        ADD COLUMN IF NOT EXISTS "verification_task_id" uuid,
        ADD COLUMN IF NOT EXISTS "reviewed_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "reviewed_by" uuid,
        ADD COLUMN IF NOT EXISTS "reviewed_by_name" character varying(255),
        ADD COLUMN IF NOT EXISTS "review_note" text
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sale_amendments"
        DROP COLUMN IF EXISTS "review_note",
        DROP COLUMN IF EXISTS "reviewed_by_name",
        DROP COLUMN IF EXISTS "reviewed_by",
        DROP COLUMN IF EXISTS "reviewed_at",
        DROP COLUMN IF EXISTS "verification_task_id",
        DROP COLUMN IF EXISTS "submitted_by_name",
        DROP COLUMN IF EXISTS "submitted_by",
        DROP COLUMN IF EXISTS "submitted_at",
        DROP COLUMN IF EXISTS "proposed"
    `);
  }
}