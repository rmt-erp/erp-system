import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 3 of the CRM funnel work: a persisted in-app notification feed
 * (see backend/libs/notification/src/entities/in-app-notification.entity.ts
 * and NotificationService#notifyUser/listForUser/etc). Backs the header
 * bell (HeaderNotificationMenu) and is written to by the three new
 * schedulers (lead follow-up, quotation expiry, document expiry) plus the
 * "lead assigned" / "quotation viewed" event hooks in LeadsService /
 * QuotationsService — one table, no per-feature notification tables.
 */
export class Migration1787400000000 implements MigrationInterface {
    name = 'Migration1787400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "auth_schema"."notifications" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "type" character varying NOT NULL,
                "title" character varying NOT NULL,
                "message" text,
                "link" character varying,
                "is_read" boolean NOT NULL DEFAULT false,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_auth_schema_notifications_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_notifications_user_id" ON "auth_schema"."notifications" ("user_id")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_notifications_is_read" ON "auth_schema"."notifications" ("is_read")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_notifications_is_read"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_notifications_user_id"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "auth_schema"."notifications"`);
    }

}