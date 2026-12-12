import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Ticketing — MULTIPLE issued ticket files per flight line.
 *
 * Adds booking_schema.booking_ticketing.ticket_files (jsonb array of file metadata) and copies the single
 * ticket of migration 1792500000000 into it, so every ticket already uploaded keeps showing. The old
 * ticket_* columns are left in place (no longer written) so rolling back loses nothing.
 *
 * Additive and safe to run more than once. Run it BEFORE restarting the backend.
 */
export class AddBookingTicketingTicketFiles1796900000000 implements MigrationInterface {
    name = 'AddBookingTicketingTicketFiles1796900000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" ADD COLUMN IF NOT EXISTS "ticket_files" jsonb NOT NULL DEFAULT '[]'::jsonb`);
        await queryRunner.query(`
            UPDATE "booking_schema"."booking_ticketing"
            SET "ticket_files" = jsonb_build_array(jsonb_build_object(
                'id', gen_random_uuid()::text,
                'path', "ticket_file_path",
                'name', COALESCE("ticket_file_name", 'ticket'),
                'mime', COALESCE("ticket_file_mime", 'application/octet-stream'),
                'size', "ticket_file_size",
                'uploadedAt', to_char("ticket_uploaded_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                'uploadedByName', "ticket_uploaded_by_name"
            ))
            WHERE "ticket_file_path" IS NOT NULL
              AND "ticket_files" = '[]'::jsonb
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_ticketing" DROP COLUMN IF EXISTS "ticket_files"`);
    }
}