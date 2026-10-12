import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Ticketing workflow (Phase 1) — one row per AIRLINE LINE of a booking.
 *
 * Ticketing records, for each flight line on a booking file:
 *   • PNR
 *   • the ACTUAL ticketed fare (entered by hand — deliberately NOT linked to the costing portal)
 *   • the ticketing time limit (TTL), which drives the "5 days before" reminder
 *   • whether the airline email (STOL / international sectors) has been sent
 *
 * `line_key` is "<dayNumber>:<index within that day's airlineSelections>", the same positional key the
 * Department Dashboard uses for its TICKETING rows, so both screens always talk about the same line.
 *
 * Purely additive — nothing existing is altered or dropped.
 */
export class AddBookingTicketing1792300000000 implements MigrationInterface {
    name = 'AddBookingTicketing1792300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_ticketing" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "booking_id" uuid NOT NULL,
                "line_key" character varying(40) NOT NULL,
                "day_number" integer NOT NULL DEFAULT 0,
                "airline_id" uuid,
                "airline_name" character varying NOT NULL,
                "sector_name" character varying,
                "flight_number" character varying,
                "travel_date" date,
                "sector_class" character varying(20) NOT NULL DEFAULT 'other',
                "pnr" character varying(40),
                "actual_fare" numeric(14,2),
                "fare_currency" character varying(8) NOT NULL DEFAULT 'USD',
                "ticketing_time_limit" TIMESTAMP WITH TIME ZONE,
                "ttl_reminder_sent_at" TIMESTAMP WITH TIME ZONE,
                "email_sent_at" TIMESTAMP WITH TIME ZONE,
                "email_sent_by_name" character varying,
                "ticketed_at" TIMESTAMP WITH TIME ZONE,
                "notes" text,
                "updated_by_id" uuid,
                "updated_by_name" character varying,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_ticketing" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_booking_ticketing_line" ON "booking_schema"."booking_ticketing" ("booking_id", "line_key")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_ticketing_ttl" ON "booking_schema"."booking_ticketing" ("ticketing_time_limit")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_ticketing_ttl"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."UQ_booking_ticketing_line"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_ticketing"`);
    }
}