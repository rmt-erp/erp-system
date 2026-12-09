import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales: every extra sale now keeps
 *   - `service_days`      the real itinerary day(s) built with the itinerary's "Add item" modal, and
 *   - `extra_booking_id`  the companion booking record that backs its itinerary page (see ExtraSalesService).
 * Additive and safe to run more than once. Run it BEFORE restarting the backend: the Bookings list now looks at
 * `extra_booking_id`.
 */
export class AddExtraSaleBookingLink1796300000002 implements MigrationInterface {
  name = 'AddExtraSaleBookingLink1796300000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "booking_schema"."extra_sales" ADD COLUMN IF NOT EXISTS "service_days" jsonb NOT NULL DEFAULT '[]'`,
    );
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" ADD COLUMN IF NOT EXISTS "extra_booking_id" uuid`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_extra_sales_extra_booking_id" ON "booking_schema"."extra_sales" ("extra_booking_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_extra_sales_extra_booking_id"`);
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" DROP COLUMN IF EXISTS "extra_booking_id"`);
    await queryRunner.query(`ALTER TABLE "booking_schema"."extra_sales" DROP COLUMN IF EXISTS "service_days"`);
  }
}