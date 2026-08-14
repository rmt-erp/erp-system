import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1786520046923 implements MigrationInterface {
    name = 'Migration1786520046923'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_logs_status"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_logs_itinerary_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_email_logs_created_at"`);
        await queryRunner.query(`CREATE TABLE "user_gmail_credentials" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" character varying NOT NULL, "gmailAddress" character varying NOT NULL, "appPassword" text NOT NULL, "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_bd83625106a1946f2aac7457daa" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_97af753549c79485bb75a7cf52" ON "user_gmail_credentials" ("userId") `);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_templates" DROP COLUMN "design"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "design"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_templates" ADD "design" character varying(30) NOT NULL DEFAULT 'classic'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "design" character varying(30) NOT NULL DEFAULT 'classic'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "design"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_templates" DROP COLUMN "design"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "design" character varying(30) NOT NULL DEFAULT 'classic'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_templates" ADD "design" character varying(30) NOT NULL DEFAULT 'classic'`);
        await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_97af753549c79485bb75a7cf52"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "user_gmail_credentials"`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_logs_created_at" ON "auth_schema"."email_logs" ("created_at") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_logs_itinerary_id" ON "auth_schema"."email_logs" ("itinerary_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_email_logs_status" ON "auth_schema"."email_logs" ("status") `);
    }

}