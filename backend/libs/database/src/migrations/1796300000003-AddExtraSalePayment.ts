import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales: the payment details typed in step 2 of the Create form.
 * Additive (all columns nullable) and safe to run more than once. Run it BEFORE restarting the backend.
 */
export class AddExtraSalePayment1796300000003 implements MigrationInterface {
  name = 'AddExtraSalePayment1796300000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sales"
        ADD COLUMN IF NOT EXISTS "payment_collection_by" varchar(255),
        ADD COLUMN IF NOT EXISTS "allowance_payable" numeric(14,2),
        ADD COLUMN IF NOT EXISTS "allowance_paid_date" date,
        ADD COLUMN IF NOT EXISTS "commission_payable" numeric(14,2),
        ADD COLUMN IF NOT EXISTS "commission_payable_date" date,
        ADD COLUMN IF NOT EXISTS "commission_tour_leader" varchar(255)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."extra_sales"
        DROP COLUMN IF EXISTS "payment_collection_by",
        DROP COLUMN IF EXISTS "allowance_payable",
        DROP COLUMN IF EXISTS "allowance_paid_date",
        DROP COLUMN IF EXISTS "commission_payable",
        DROP COLUMN IF EXISTS "commission_payable_date",
        DROP COLUMN IF EXISTS "commission_tour_leader"
    `);
  }
}