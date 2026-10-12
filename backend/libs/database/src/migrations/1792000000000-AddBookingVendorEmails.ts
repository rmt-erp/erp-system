import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 3 — per-booking vendor emails (Reservation workflow).
 *
 * booking_schema.booking_vendor_emails: one row per email the office sent to ONE vendor about ONE
 * booking (preliminary booking / amendment / final booking + vouchers). It is the audit trail the
 * Itinerary table shows ("Preliminary sent 3 Oct") and what Phase 4's "send the final confirmation
 * ~15 days before" reminder will read.
 *
 * Purely additive — nothing existing is altered.
 */
export class AddBookingVendorEmails1792000000000 implements MigrationInterface {
    name = 'AddBookingVendorEmails1792000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_vendor_emails" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "booking_id" uuid NOT NULL,
                "section" character varying(20) NOT NULL,
                "kind" character varying(20) NOT NULL,
                "vendor_id" uuid,
                "vendor_name" character varying NOT NULL,
                "itinerary_ids" jsonb NOT NULL DEFAULT '[]',
                "day_numbers" jsonb NOT NULL DEFAULT '[]',
                "to_emails" jsonb NOT NULL DEFAULT '[]',
                "cc_emails" jsonb NOT NULL DEFAULT '[]',
                "subject" character varying NOT NULL,
                "template_id" uuid,
                "template_name" character varying,
                "voucher_ids" jsonb NOT NULL DEFAULT '[]',
                "task_ids" jsonb NOT NULL DEFAULT '[]',
                "email_log_id" uuid,
                "status" character varying(10) NOT NULL DEFAULT 'sent',
                "error_message" text,
                "sent_by_id" uuid,
                "sent_by_name" character varying,
                "sent_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_vendor_emails" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_vendor_emails_booking" ON "booking_schema"."booking_vendor_emails" ("booking_id", "sent_at")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_vendor_emails_vendor" ON "booking_schema"."booking_vendor_emails" ("booking_id", "vendor_id", "kind")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_vendor_emails_vendor"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_vendor_emails_booking"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_vendor_emails"`);
    }
}