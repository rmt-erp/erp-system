import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales — "Payment Status" column of the Extra Sales table: 'confirmed' | 'cancelled' (NULL = not set yet).
 *
 * One nullable column on booking_schema.extra_sales; nothing existing is altered. Safe to run more than once.
 * Run it BEFORE restarting the backend.
 */
export class AddExtraSalePaymentStatus1797000000000 implements MigrationInterface {
  name = 'AddExtraSalePaymentStatus1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" ADD COLUMN IF NOT EXISTS "payment_status" varchar(20)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" DROP COLUMN IF EXISTS "payment_status"`);
  }
}