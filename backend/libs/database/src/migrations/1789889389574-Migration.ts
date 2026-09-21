import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Schema drift sync (lead_guests enums, itinerary_comments index, fiscal_setting default).
 *
 * NOTE: this file was originally produced by `migration:generate` against a
 * local DB that was missing objects already created by earlier migrations.
 * It has been hand-trimmed so it is safe on databases that already ran them:
 *
 *  - booking_comments is NOT created here — Migration1788600000000 owns it.
 *  - itinerary_comments.created_at/updated_at are NOT dropped/re-added
 *    (that destroyed data and downgraded timestamptz -> timestamp). The
 *    entity now declares `type: 'timestamptz'` so no change is needed.
 *  - lead_guests varchar columns are converted to enums in place with
 *    `USING`, instead of DROP COLUMN + ADD COLUMN, so existing guest data
 *    is preserved. Values that don't match an enum member become NULL.
 */
export class Migration1789889389574 implements MigrationInterface {
    name = 'Migration1789889389574'

    private static readonly LEAD_GUEST_ENUMS: Array<{ column: string; type: string; values: string[] }> = [
        { column: 'gender', type: 'lead_guests_gender_enum', values: ['male', 'female', 'other', 'prefer_not_to_say'] },
        { column: 'relationship', type: 'lead_guests_relationship_enum', values: ['self', 'spouse', 'child', 'colleague', 'friend', 'other'] },
        { column: 'visa_status', type: 'lead_guests_visa_status_enum', values: ['required', 'not_required', 'in_process', 'approved'] },
        { column: 'room_sharing_preference', type: 'lead_guests_room_sharing_preference_enum', values: ['single', 'double', 'twin', 'triple'] },
    ];

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP CONSTRAINT IF EXISTS "FK_lead_guests_lead_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_itineraries_lock_requested_at"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_itinerary_comments_itinerary_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_itinerary_comments_status"`);

        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);

        // varchar -> enum, preserving data (case-insensitive match, unknown -> NULL)
        for (const { column, type, values } of Migration1789889389574.LEAD_GUEST_ENUMS) {
            const list = values.map((v) => `'${v}'`).join(', ');
            await queryRunner.query(`CREATE TYPE "crm_schema"."${type}" AS ENUM(${list})`);
            await queryRunner.query(
                `ALTER TABLE "crm_schema"."lead_guests" ALTER COLUMN "${column}" TYPE "crm_schema"."${type}" ` +
                `USING (CASE WHEN lower(trim("${column}")) IN (${list}) THEN lower(trim("${column}"))::"crm_schema"."${type}" ELSE NULL END)`,
            );
        }

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_c1537c9fc8152831c6cac1fbb5" ON "auth_schema"."itinerary_comments" ("itinerary_id") `);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD CONSTRAINT "FK_d4a41c57ce3381da244193ce54d" FOREIGN KEY ("lead_id") REFERENCES "crm_schema"."leads"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP CONSTRAINT "FK_d4a41c57ce3381da244193ce54d"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_c1537c9fc8152831c6cac1fbb5"`);

        for (const { column, type } of [...Migration1789889389574.LEAD_GUEST_ENUMS].reverse()) {
            await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ALTER COLUMN "${column}" TYPE character varying USING "${column}"::text`);
            await queryRunner.query(`DROP TYPE "crm_schema"."${type}"`);
        }

        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`CREATE INDEX "IDX_itinerary_comments_status" ON "auth_schema"."itinerary_comments" ("itinerary_id", "status") `);
        await queryRunner.query(`CREATE INDEX "IDX_itinerary_comments_itinerary_id" ON "auth_schema"."itinerary_comments" ("itinerary_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_itineraries_lock_requested_at" ON "auth_schema"."itineraries" ("lock_requested_at") `);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD CONSTRAINT "FK_lead_guests_lead_id" FOREIGN KEY ("lead_id") REFERENCES "crm_schema"."leads"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

}