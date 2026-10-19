import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Ticketing — the issued ticket file.
 *
 * Ticketing uploads the issued ticket (PDF / image) against each airline line of a booking; Sales
 * downloads it from the same line. Only the file's metadata lives in the database — the file itself is
 * on disk under uploads/booking-tickets (see BookingTicketingService).
 *
 * Purely additive and idempotent — every column is nullable, nothing existing is altered or dropped.
 */
export class AddBookingTicketingTicketFile1792500000000 implements MigrationInterface {
    name = 'AddBookingTicketingTicketFile1792500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_file_path" text`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_file_name" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_file_mime" character varying(100)`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_file_size" integer`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_uploaded_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_uploaded_by_name" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_uploaded_by_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_uploaded_at"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_file_size"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_file_mime"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_file_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_file_path"`);
    }
}