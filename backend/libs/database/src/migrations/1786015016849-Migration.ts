import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1786015016849 implements MigrationInterface {
    name = 'Migration1786015016849'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "auth_schema"."email_logs_status_enum" AS ENUM('sent', 'failed')`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."email_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "source_type" character varying(40) NOT NULL DEFAULT 'itinerary', "itinerary_id" uuid, "source_title" character varying(255), "template_id" uuid, "template_name" character varying(150), "to" jsonb NOT NULL, "cc" jsonb NOT NULL DEFAULT '[]', "reply_to" character varying(255), "subject" character varying(255) NOT NULL, "body_html" text NOT NULL, "attachment_filename" character varying(255), "status" "auth_schema"."email_logs_status_enum" NOT NULL, "error_message" text, "sent_by_user_id" uuid, "sent_by_name" character varying(150), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_999382218924e953a790d340571" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_8fa8c951a0652c1ec745d79492" ON "auth_schema"."email_logs" ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_29df152137b6624c378bf6d1e6" ON "auth_schema"."email_logs" ("itinerary_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_23826d0c5be7cadcd5eeb88708" ON "auth_schema"."email_logs" ("status") `);
        await queryRunner.query(`CREATE TABLE "auth_schema"."email_templates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(150) NOT NULL, "category" character varying(60) NOT NULL DEFAULT 'general', "subject" character varying(255) NOT NULL, "body_html" text NOT NULL, "is_default" boolean NOT NULL DEFAULT false, "placeholders" jsonb NOT NULL DEFAULT '[]', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_06c564c515d8cdb40b6f3bfbbb4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "auth_schema"."email_templates"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_23826d0c5be7cadcd5eeb88708"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_29df152137b6624c378bf6d1e6"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_8fa8c951a0652c1ec745d79492"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."email_logs"`);
        await queryRunner.query(`DROP TYPE "auth_schema"."email_logs_status_enum"`);
    }

}
