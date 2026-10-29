import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Flight lines — Arrival / Departure details entered by the Sales department.
 *
 * On the booking detail page's Itinerary table, the Flight band gets two extra columns:
 *   • Arrival   — flight number + arrival time
 *   • Departure — flight number + departure time
 * Only the Sales department can fill them in (see BookingTicketingService#saveSalesFlightInfo).
 * They live on the flight line's existing booking_ticketing record, next to PNR / TTL.
 *
 * Purely additive and idempotent — every column is nullable, nothing existing is altered or dropped.
 * Times are stored as "HH:mm" (24-hour) text.
 */
export class AddBookingTicketingSalesFlightInfo1793000000000 implements MigrationInterface {
    name = 'AddBookingTicketingSalesFlightInfo1793000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "arrival_flight_number" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "arrival_time" character varying(5)`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "departure_flight_number" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "departure_time" character varying(5)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "departure_time"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "departure_flight_number"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "arrival_time"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "arrival_flight_number"`);
    }
}