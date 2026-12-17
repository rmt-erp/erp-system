import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Permit documents — MULTIPLE uploaded files per permit line of a booking.
 *
 * Creates booking_schema.booking_permit_files: one row per (booking, permit line) holding the file
 * metadata as a jsonb array (`files`). The files themselves live on disk under uploads/booking-permits.
 * A permit line is identified like the Ticketing lines: "<dayNumber>:<index within that day's permitSelections>".
 *
 * Purely additive and safe to run more than once — no existing table is touched.
 * Run it BEFORE restarting the backend.
 */
export class CreateBookingPermitFiles1797700000000 implements MigrationInterface {
    name = 'CreateBookingPermitFiles1797700000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_permit_files" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "booking_id" uuid NOT NULL,
                "line_key" character varying(40) NOT NULL,
                "day_number" integer NOT NULL DEFAULT 0,
                "permit_name" character varying,
                "files" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "updated_by_id" uuid,
                "updated_by_name" character varying,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_permit_files" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_booking_permit_files_booking_line" ON "booking_schema"."booking_permit_files" ("booking_id", "line_key")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_permit_files"`);
    }
}