import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Per-row status on the Department Dashboard.
 *
 *   bookings.line_statuses  jsonb, default {} — { "<LINE_KEY>": "<status>" }
 *
 * LINE_KEY identifies ONE row of ONE department's table, as
 * `<DEPARTMENT_CODE>:<dayNumber>:<index within that day>`
 * (e.g. "HOTEL:2:0"). Statuses are one of: confirmed, cancelled,
 * not_available, wait_listed. This is independent of bookings.status, so
 * changing one row no longer rewrites every row of the booking.
 */
export class AddBookingLineStatuses1791500000000 implements MigrationInterface {
  name = 'AddBookingLineStatuses1791500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "line_statuses" jsonb NOT NULL DEFAULT '{}'::jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "line_statuses"
    `);
  }
}