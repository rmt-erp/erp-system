import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Email logs: department tag + stored attachments.
 *
 *  - auth_schema.email_logs.department: which part of the business the email belongs to
 *    (stay / transport / flight / guide / suppliers / itinerary / agent / customer / vendor / other).
 *    Powers the "department" filter on the Email Logs page. Existing rows are back-filled from their
 *    source_type and (for vendor emails) from booking_vendor_emails.section.
 *  - auth_schema.email_log_attachments: the real files that went out with an email, so the log can show
 *    them, let the user download them, and let them be deleted from the log later.
 *
 * Purely additive — nothing existing is altered or dropped.
 */
export class AddEmailLogDepartmentAndAttachments1797100000000 implements MigrationInterface {
    name = 'AddEmailLogDepartmentAndAttachments1797100000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD COLUMN IF NOT EXISTS "department" character varying(30) NOT NULL DEFAULT 'other'`);

        // Back-fill from the source the email came from.
        await queryRunner.query(`UPDATE "auth_schema"."email_logs" SET "department" = 'itinerary' WHERE "source_type" = 'itinerary'`);
        await queryRunner.query(`UPDATE "auth_schema"."email_logs" SET "department" = 'guide' WHERE "source_type" = 'booking_guide'`);
        await queryRunner.query(`UPDATE "auth_schema"."email_logs" SET "department" = 'flight' WHERE "source_type" = 'booking_ticketing'`);
        await queryRunner.query(`UPDATE "auth_schema"."email_logs" SET "department" = 'vendor' WHERE "source_type" = 'department_vendor'`);
        await queryRunner.query(`UPDATE "auth_schema"."email_logs" SET "department" = 'vendor' WHERE "source_type" = 'booking_vendor'`);
        // Vendor emails know their exact section (stay / transport / flight / suppliers).
        await queryRunner.query(`
            UPDATE "auth_schema"."email_logs" l
               SET "department" = e."section"
              FROM "booking_schema"."booking_vendor_emails" e
             WHERE e."email_log_id" = l."id" AND e."section" IS NOT NULL
        `);

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_logs_department" ON "auth_schema"."email_logs" ("department")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_logs_sent_by_user" ON "auth_schema"."email_logs" ("sent_by_user_id")`);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "auth_schema"."email_log_attachments" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "email_log_id" uuid NOT NULL,
                "filename" character varying(255) NOT NULL,
                "content_type" character varying(150) NOT NULL DEFAULT 'application/octet-stream',
                "size_bytes" integer NOT NULL DEFAULT 0,
                "content" bytea NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_email_log_attachments" PRIMARY KEY ("id"),
                CONSTRAINT "FK_email_log_attachments_log" FOREIGN KEY ("email_log_id")
                    REFERENCES "auth_schema"."email_logs"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_log_attachments_log" ON "auth_schema"."email_log_attachments" ("email_log_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_log_attachments_log"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "auth_schema"."email_log_attachments"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_logs_sent_by_user"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_logs_department"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN IF EXISTS "department"`);
    }
}
