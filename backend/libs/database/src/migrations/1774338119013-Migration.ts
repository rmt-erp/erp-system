import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1774338119013 implements MigrationInterface {
    name = 'Migration1774338119013'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "market_pricing"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "pay_terms_days"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "credit_limit_npr"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "business_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "description" text`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "agent_pricing" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "custom_room_types" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "fit_margin" numeric(5,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "git_margin" numeric(5,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "commission_margin" numeric(5,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "commission_margin"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "git_margin"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "fit_margin"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "custom_room_types"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "agent_pricing"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "description"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "business_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "credit_limit_npr" numeric(12,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "pay_terms_days" integer NOT NULL DEFAULT '30'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "market_pricing" jsonb`);
    }

}
