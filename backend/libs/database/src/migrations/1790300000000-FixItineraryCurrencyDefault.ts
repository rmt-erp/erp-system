import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The itineraries.currency column defaulted to 'NPR', but nothing on the
 * itinerary builder ever lets the office pick a currency — every itinerary
 * is quoted and priced in USD throughout its pricing sheet and PDF
 * (calculateItineraryCosting's fallback, the permit-line currency fallback,
 * every booking-creation default). So every itinerary silently inherited
 * 'NPR' from this stray default while actually being priced in USD,
 * cascading into bookings created from them (see the invoice showing
 * "NPR" for a trip quoted entirely in USD).
 *
 * This changes the column default going forward AND backfills existing
 * rows still sitting on the untouched 'NPR' default — safe to do broadly
 * since there is no code path that ever wrote 'NPR' intentionally.
 *
 * NOTE: this does not touch bookings.currency or bookings.costing/
 * total_amount on already-created bookings — those were frozen at booking
 * creation time from whatever the itinerary's currency was then, and
 * fixing them retroactively means re-deriving each booking's real total
 * (also affected by the separate per-pax/markup scaling fix), which isn't
 * safe to do blindly in a schema migration. Existing affected bookings
 * should be corrected individually (e.g. via the booking Edit flow, which
 * re-submits a fresh costing snapshot).
 */
export class FixItineraryCurrencyDefault1790300000000 implements MigrationInterface {
    name = 'FixItineraryCurrencyDefault1790300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ALTER COLUMN "currency" SET DEFAULT 'USD'`);
        await queryRunner.query(`UPDATE "auth_schema"."itineraries" SET "currency" = 'USD' WHERE "currency" = 'NPR'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Not reversible in the general case (we can't tell which rows were
        // 'NPR' before this ran vs. defaulted to 'USD' by it) — restore only
        // the column default, leave the backfilled data as-is.
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ALTER COLUMN "currency" SET DEFAULT 'NPR'`);
    }
}