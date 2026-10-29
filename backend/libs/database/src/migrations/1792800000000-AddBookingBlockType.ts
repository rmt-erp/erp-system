import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Block bookings.
 *
 * The New Booking screen now asks which kind of booking to create:
 *   - "standard" (the original flow — pax details, costing, invoices…)
 *   - "block"    (a room block held for an agent: agent, file name, pax size,
 *                 travel dates and a count of Single / Double-Twin rooms; no
 *                 pax details, cost breakdown, invoices or finance)
 *
 *   bookings.booking_type             'standard' | 'block', default 'standard'
 *                                     (every existing row backfills to 'standard')
 *   bookings.block_single_rooms       number of single rooms blocked
 *   bookings.block_double_twin_rooms  number of double/twin rooms blocked
 *
 * Purely additive — no existing column is touched.
 */
export class AddBookingBlockType1792800000000 implements MigrationInterface {
  name = 'AddBookingBlockType1792800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "booking_type" character varying(20) NOT NULL DEFAULT 'standard',
      ADD COLUMN IF NOT EXISTS "block_single_rooms" integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS "block_double_twin_rooms" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "block_double_twin_rooms",
      DROP COLUMN IF EXISTS "block_single_rooms",
      DROP COLUMN IF EXISTS "booking_type"
    `);
  }
}