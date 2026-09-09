import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Supports adding hotel/transport/airline/guide/permit/activity/activity-
 * supplier items to a booking AFTER it's already been created — the
 * booking Edit page's new "Additional Services" section — and comparing
 * the resulting costing/booking against how it was originally created.
 * See BookingsService#update and the booking Edit page.
 *
 * Two changes:
 *   1. bookings.added_items (jsonb, default '{}') — items added post-
 *      creation, keyed by day number, kept separate from the frozen
 *      itinerary_snapshot so "what was originally booked" never gets
 *      rewritten.
 *   2. bookings.original_costing (jsonb, nullable) — a frozen copy of
 *      `costing` exactly as it stood the first time the booking was ever
 *      saved. Existing rows backfill from their current `costing` so every
 *      booking has a comparison baseline immediately, not just ones edited
 *      after this migration runs.
 */
export class AddBookingAddedItems1788900000000 implements MigrationInterface {
  name = 'AddBookingAddedItems1788900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "added_items" jsonb NOT NULL DEFAULT '{}'
    `);

    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "original_costing" jsonb
    `);

    // Backfill: every existing booking's original costing is whatever
    // costing it currently has — there have been no added items yet for
    // any of them, so "original" and "current" are still the same thing.
    await queryRunner.query(`
      UPDATE "booking_schema"."bookings"
      SET "original_costing" = "costing"
      WHERE "original_costing" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "original_costing"
    `);

    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "added_items"
    `);
  }
}