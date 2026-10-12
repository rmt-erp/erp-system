import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 4 — vendor answers + the "send the final booking ~15 days before" reminder.
 *
 * 1) booking_tasks.status gets three more values, set by the department a request was sent to once
 *    the vendor answers the preliminary email: confirmed, waitlisted, not_confirmed ("Not able to
 *    confirm").
 *    NOTE: ALTER TYPE ... ADD VALUE inside a transaction needs PostgreSQL 12 or newer.
 * 2) booking_schema.booking_vendor_email_reminders remembers which reminders were already sent, so
 *    the daily check never repeats itself.
 *
 * Purely additive — nothing existing is altered or dropped.
 */
export class AddVendorResponseAndFinalReminders1792100000000 implements MigrationInterface {
    name = 'AddVendorResponseAndFinalReminders1792100000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TYPE "booking_schema"."booking_tasks_status_enum" ADD VALUE IF NOT EXISTS 'confirmed'`);
        await queryRunner.query(`ALTER TYPE "booking_schema"."booking_tasks_status_enum" ADD VALUE IF NOT EXISTS 'waitlisted'`);
        await queryRunner.query(`ALTER TYPE "booking_schema"."booking_tasks_status_enum" ADD VALUE IF NOT EXISTS 'not_confirmed'`);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_vendor_email_reminders" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "booking_id" uuid NOT NULL,
                "section" character varying(20) NOT NULL,
                "vendor_id" uuid NOT NULL,
                "stage" character varying(10) NOT NULL,
                "service_date" date,
                "notified_user_ids" jsonb NOT NULL DEFAULT '[]',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_vendor_email_reminders" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_booking_vendor_email_reminders" ON "booking_schema"."booking_vendor_email_reminders" ("booking_id", "section", "vendor_id", "stage")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."UQ_booking_vendor_email_reminders"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_vendor_email_reminders"`);
        // PostgreSQL cannot remove a value from an enum type; the three task statuses stay (harmless).
    }
}
