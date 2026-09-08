import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds multi-package support to bookings — Sales can now select more than
 * one costing package (e.g. "International Arrival Package" + "Cooking
 * Course" + "Annapurna Poonhill Trek") and combine them into one complete
 * booking (see BookingsService#createFromItinerary).
 *
 * - itinerary_ids: every selected package's itinerary id, in order. Backfilled
 *   from the existing single itinerary_id so older bookings keep working.
 * - packages: display metadata (title/destination/day range) for each
 *   selected package. Left empty for pre-existing bookings — they only ever
 *   had one package, whose title/destination already live on the existing
 *   itinerary_title/destination columns.
 */
export class Migration1788700000000 implements MigrationInterface {
    name = 'Migration1788700000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "itinerary_ids" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "packages" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`
            UPDATE "booking_schema"."bookings"
            SET "itinerary_ids" = jsonb_build_array("itinerary_id")
            WHERE "itinerary_id" IS NOT NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "packages"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "itinerary_ids"`);
    }
}