import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds a `design` column to email_templates and email_logs — each template
 * now carries which visual email shell (header banner / accent color /
 * footer) it renders with at send time (see mail/utils/email-design.util.ts
 * on the backend for the design keys and mail's Send Email modal on the
 * frontend for where this shows up as a color swatch).
 *
 * Written with IF EXISTS / IF NOT EXISTS throughout so this is safe to run
 * whether or not Migration1785920000000 (which creates these tables) has
 * already executed on this database.
 */
export class Migration1785921000000 implements MigrationInterface {
    name = 'Migration1785921000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE IF EXISTS "auth_schema"."email_templates" ADD COLUMN IF NOT EXISTS "design" character varying(30) NOT NULL DEFAULT 'classic'`);
        await queryRunner.query(`ALTER TABLE IF EXISTS "auth_schema"."email_logs" ADD COLUMN IF NOT EXISTS "design" character varying(30) NOT NULL DEFAULT 'classic'`);

        // Give the 5 seeded "itinerary" templates distinct designs so they
        // actually look different in the recipient's inbox out of the box.
        await queryRunner.query(`
            UPDATE "auth_schema"."email_templates" SET "design" = CASE "name"
                WHEN 'Standard Itinerary'   THEN 'classic'
                WHEN 'Quotation Follow-up'  THEN 'ocean'
                WHEN 'Final Confirmation'   THEN 'forest'
                WHEN 'Revised Itinerary'    THEN 'sunset'
                WHEN 'Gentle Reminder'      THEN 'slate'
                ELSE "design"
            END
            WHERE "category" = 'itinerary'
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE IF EXISTS "auth_schema"."email_logs" DROP COLUMN IF EXISTS "design"`);
        await queryRunner.query(`ALTER TABLE IF EXISTS "auth_schema"."email_templates" DROP COLUMN IF EXISTS "design"`);
    }

}