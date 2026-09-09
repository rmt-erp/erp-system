import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Supports "service-only" bookings — created directly from selected
 * vendors/services (hotel, transport, guide, permit, activity, activity
 * supplier, airline) rather than from a Verified & Locked itinerary costing
 * package. See BookingsService#createFromItinerary's new branch and the
 * reversed /bookings/new flow (booking form first, then either "Select
 * Itinerary" or "Add Service/Vendor").
 *
 * Two changes:
 *   1. bookings.itinerary_id becomes nullable — a service-only booking has
 *      no source itinerary at all (itinerary_ids stays `[]`, packages
 *      stays `[]`, exactly like today's empty-array default).
 *   2. bookings.source_type ('itinerary' | 'service') records which flow
 *      created the booking, purely so the Bookings list / detail page can
 *      show a "Service Booking" badge instead of the packages list it
 *      shows for itinerary-based bookings — existing rows all backfill to
 *      'itinerary' since every booking before this migration came from one.
 */
export class AllowServiceOnlyBookings1788800000000 implements MigrationInterface {
  name = 'AllowServiceOnlyBookings1788800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ALTER COLUMN "itinerary_id" DROP NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "source_type" character varying(20) NOT NULL DEFAULT 'itinerary'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "source_type"
    `);

    // Any service-only bookings created while this migration was applied
    // have no itinerary_id to restore — leaving them NULL rather than
    // failing the rollback; re-apply the migration to resume supporting them.
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ALTER COLUMN "itinerary_id" SET NOT NULL
    `);
  }
}