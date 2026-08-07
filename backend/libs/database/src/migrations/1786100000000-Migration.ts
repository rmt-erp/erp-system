import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Seeds the 5 default "itinerary" email templates. These rows previously
 * only ever existed in local dev DBs (created by hand while testing) — no
 * migration ever inserted them, so Migration1785921000000's design UPDATE
 * silently matched 0 rows everywhere else.
 *
 * Deliberately a separate, later migration rather than editing
 * Migration1785921000000 in place — that migration is already recorded as
 * executed (by name) on both local and production, so TypeORM will never
 * re-run it just because its file content changed; a new migration is the
 * only way to get this insert to actually run anywhere it's already
 * "completed".
 *
 * TODO: subject/body_html below are placeholder copy — replace with your
 * real wording from local before running in production:
 *   SELECT name, category, subject, body_html, is_default
 *   FROM auth_schema.email_templates WHERE category = 'itinerary' ORDER BY name;
 */
export class Migration1786100000000 implements MigrationInterface {
    name = 'Migration1786100000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            INSERT INTO "auth_schema"."email_templates"
                ("name", "category", "subject", "body_html", "is_default", "placeholders")
            VALUES
                (
                    'Standard Itinerary',
                    'itinerary',
                    'Your itinerary for {{itineraryTitle}}',
                    '<p>Hi,</p><p>Please find attached the detailed itinerary for <strong>{{itineraryTitle}}</strong>. Let us know if you have any questions.</p><p>Best regards</p>',
                    true,
                    '["itineraryTitle"]'
                ),
                (
                    'Quotation Follow-up',
                    'itinerary',
                    'Following up on your {{itineraryTitle}} quotation',
                    '<p>Hi,</p><p>Just following up on the quotation we sent for <strong>{{itineraryTitle}}</strong> — happy to answer any questions or adjust anything before you confirm.</p><p>Best regards</p>',
                    false,
                    '["itineraryTitle"]'
                ),
                (
                    'Final Confirmation',
                    'itinerary',
                    '{{itineraryTitle}} — confirmed',
                    '<p>Hi,</p><p>Great news — <strong>{{itineraryTitle}}</strong> is now fully confirmed. The final itinerary is attached for your records.</p><p>Best regards</p>',
                    false,
                    '["itineraryTitle"]'
                ),
                (
                    'Revised Itinerary',
                    'itinerary',
                    'Updated itinerary for {{itineraryTitle}}',
                    '<p>Hi,</p><p>Attached is the revised itinerary for <strong>{{itineraryTitle}}</strong> with the recent changes applied. Please review and let us know if everything looks right.</p><p>Best regards</p>',
                    false,
                    '["itineraryTitle"]'
                ),
                (
                    'Gentle Reminder',
                    'itinerary',
                    'A quick reminder about {{itineraryTitle}}',
                    '<p>Hi,</p><p>Just a gentle reminder about the upcoming <strong>{{itineraryTitle}}</strong> — the itinerary is attached again for convenience.</p><p>Best regards</p>',
                    false,
                    '["itineraryTitle"]'
                )
            ON CONFLICT DO NOTHING
        `);

        // Re-apply the per-template designs now that the rows actually
        // exist — Migration1785921000000's UPDATE ran before these rows did
        // and had nothing to match, so it's repeated here.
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
        await queryRunner.query(`
            DELETE FROM "auth_schema"."email_templates"
            WHERE "category" = 'itinerary'
              AND "name" IN ('Standard Itinerary', 'Quotation Follow-up', 'Final Confirmation', 'Revised Itinerary', 'Gentle Reminder')
        `);
    }

}