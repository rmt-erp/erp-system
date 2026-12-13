import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Email logs: link each booking email to its booking.
 *
 *  - auth_schema.email_logs.booking_id: the booking the email was sent from (nullable — itinerary / CRM
 *    emails have none). Powers the "Email Logs" list on the booking's Memo tab.
 *  - Back-fill: vendor emails via booking_vendor_emails.email_log_id, and the other booking emails by the
 *    booking number their source_title starts with (only when that number matches exactly ONE booking).
 *
 * Purely additive — nothing existing is altered or dropped.
 */
export class AddEmailLogBookingId1797200000000 implements MigrationInterface {
    name = 'AddEmailLogBookingId1797200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD COLUMN IF NOT EXISTS "booking_id" uuid`);

        await queryRunner.query(`
            UPDATE "auth_schema"."email_logs" l
               SET "booking_id" = e."booking_id"
              FROM "booking_schema"."booking_vendor_emails" e
             WHERE e."email_log_id" = l."id" AND l."booking_id" IS NULL
        `);

        await queryRunner.query(`
            UPDATE "auth_schema"."email_logs" l
               SET "booking_id" = b."id"
              FROM "booking_schema"."bookings" b
             WHERE l."booking_id" IS NULL
               AND l."source_type" IN ('booking_customer', 'booking_agent', 'booking_guide', 'booking_ticketing', 'booking_vendor')
               AND b."booking_number" <> ''
               AND split_part(l."source_title", ' · ', 1) = b."booking_number"
               AND (SELECT COUNT(*) FROM "booking_schema"."bookings" b2 WHERE b2."booking_number" = b."booking_number") = 1
        `);

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_logs_booking" ON "auth_schema"."email_logs" ("booking_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_logs_booking"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN IF EXISTS "booking_id"`);
    }
}