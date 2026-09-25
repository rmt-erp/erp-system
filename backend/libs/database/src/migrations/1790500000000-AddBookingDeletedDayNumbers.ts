import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Supports deleting a day out of an existing booking's "Itinerary Days" on
 * the booking Edit page (BookingDayAccordion's onDeleteDay, same control the
 * New Booking page already uses) — see BookingsService#update and
 * Booking.deletedDayNumbers.
 *
 * bookings.deleted_day_numbers (jsonb, default '[]') — the ORIGINAL day
 * numbers (from itinerary_snapshot, before any deletion) the office has
 * removed from this booking. Kept separate from itinerary_snapshot, which
 * stays untouched forever as the locked, originally-quoted record — see the
 * column comment on the entity for why the two must not be merged.
 */
export class AddBookingDeletedDayNumbers1790500000000 implements MigrationInterface {
  name = 'AddBookingDeletedDayNumbers1790500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "deleted_day_numbers" jsonb NOT NULL DEFAULT '[]'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "deleted_day_numbers"
    `);
  }
}