import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales — the Super Admin can now APPROVE or DECLINE (not only "verify") an extra sale.
 *
 *   • `approval_status`  'pending' | 'approved' | 'declined'  (new extra sales start 'pending')
 *   • `declined_at` / `declined_by` / `declined_by_name` / `decline_reason`
 *
 * Existing rows are carried over: every extra sale that is already verified becomes 'approved'; the rest stay 'pending'.
 * `is_verified` is kept and stays true only while the sale is approved.
 *
 * Additive and safe to run more than once. Run it BEFORE restarting the backend.
 */
export class AddExtraSaleApprovalStatus1796600000000 implements MigrationInterface {
  name = 'AddExtraSaleApprovalStatus1796600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sales"
        ADD COLUMN IF NOT EXISTS "approval_status" varchar(20) NOT NULL DEFAULT 'pending',
        ADD COLUMN IF NOT EXISTS "declined_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "declined_by" uuid,
        ADD COLUMN IF NOT EXISTS "declined_by_name" varchar(255),
        ADD COLUMN IF NOT EXISTS "decline_reason" text
    `);
    await queryRunner.query(
      `UPDATE "booking_schema"."extra_sales" SET "approval_status" = 'approved'
        WHERE "is_verified" = true AND "approval_status" = 'pending'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sales"
        DROP COLUMN IF EXISTS "decline_reason",
        DROP COLUMN IF EXISTS "declined_by_name",
        DROP COLUMN IF EXISTS "declined_by",
        DROP COLUMN IF EXISTS "declined_at",
        DROP COLUMN IF EXISTS "approval_status"
    `);
  }
}
