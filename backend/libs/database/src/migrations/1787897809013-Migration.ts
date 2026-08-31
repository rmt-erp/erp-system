import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1787897809013 implements MigrationInterface {
    name = 'Migration1787897809013'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "recipient_type" character varying(20) NOT NULL DEFAULT 'other'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "recipient_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "customer_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "lead_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" ADD "agent_id" uuid`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "itinerary_id" uuid`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "itinerary_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "agent_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "lead_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "customer_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "recipient_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."email_logs" DROP COLUMN "recipient_type"`);
    }

}
