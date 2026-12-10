import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales — verification by the Super Admin, and "Allowance payable" becomes a person's name.
 *
 *   • `is_verified` / `verified_at` / `verified_by` / `verified_by_name` / `verification_task_id`
 *     Every new extra sale starts unverified (red row + red lock in the list) until the Super Admin completes the
 *     verification. Extra sales that ALREADY exist were created before this feature, so they are marked verified once —
 *     only when the column is first added, so running the migration again never re-verifies anything.
 *   • `allowance_payable_name` (text) holds the person the allowance is payable to. The old numeric
 *     `allowance_payable` column is left untouched (additive, nothing is lost) and is simply no longer used.
 *
 * Additive and safe to run more than once. Run it BEFORE restarting the backend.
 */
export class AddExtraSaleVerification1796500000000 implements MigrationInterface {
  name = 'AddExtraSaleVerification1796500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existing = await queryRunner.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'booking_schema' AND table_name = 'extra_sales' AND column_name = 'is_verified'`,
    );
    const firstRun = existing.length === 0;

    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sales"
        ADD COLUMN IF NOT EXISTS "is_verified" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "verified_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "verified_by" uuid,
        ADD COLUMN IF NOT EXISTS "verified_by_name" varchar(255),
        ADD COLUMN IF NOT EXISTS "verification_task_id" uuid,
        ADD COLUMN IF NOT EXISTS "allowance_payable_name" varchar(255)
    `);

    if (firstRun) {
      // Extra sales that existed before verification was introduced are treated as already verified.
      await queryRunner.query(
        `UPDATE "booking_schema"."extra_sales" SET "is_verified" = true, "verified_at" = now()`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sales"
        DROP COLUMN IF EXISTS "allowance_payable_name",
        DROP COLUMN IF EXISTS "verification_task_id",
        DROP COLUMN IF EXISTS "verified_by_name",
        DROP COLUMN IF EXISTS "verified_by",
        DROP COLUMN IF EXISTS "verified_at",
        DROP COLUMN IF EXISTS "is_verified"
    `);
  }
}