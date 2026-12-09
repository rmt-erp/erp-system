import { MigrationInterface, QueryRunner } from 'typeorm';

/** Extra Sales: adds the free-text "Review" note typed at the bottom of step 1. Additive and safe to run more than once. */
export class AddExtraSaleReview1796300000001 implements MigrationInterface {
  name = 'AddExtraSaleReview1796300000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" ADD COLUMN IF NOT EXISTS "review" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" DROP COLUMN IF EXISTS "review"`);
  }
}