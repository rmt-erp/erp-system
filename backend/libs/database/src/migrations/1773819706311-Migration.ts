import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773819706311 implements MigrationInterface {
    name = 'Migration1773819706311'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."vendor_partner_groups" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "category_id" uuid NOT NULL, "name" character varying(255) NOT NULL, "color" character varying(20), "description" character varying(500), "base_comm_pct" numeric(5,2) NOT NULL DEFAULT '0', "pay_terms_days" integer NOT NULL DEFAULT '30', "credit_limit_npr" numeric(12,2) NOT NULL DEFAULT '0', "code" character varying(20), "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_3181ff3652b454a6953e377575a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "partner_group"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "tds_rate"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "room_rates"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "partner_group_id" character varying(100)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "partner_group_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "tds_rate_override" numeric(5,2)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "financial_policy_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "room_type_rates" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "meal_extra_services" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "child_pricing" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "market_pricing" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "rate_seasons" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "cancellation_policy" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "inclusion_tags" jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD CONSTRAINT "FK_be496821fa94d8681def1e151dd" FOREIGN KEY ("financial_policy_id") REFERENCES "auth_schema"."financial_policy"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD CONSTRAINT "FK_3470583d8de8e4a514551f04fee" FOREIGN KEY ("category_id") REFERENCES "auth_schema"."vendor_categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP CONSTRAINT "FK_3470583d8de8e4a514551f04fee"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP CONSTRAINT "FK_be496821fa94d8681def1e151dd"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "inclusion_tags"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "cancellation_policy"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "rate_seasons"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "market_pricing"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "child_pricing"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "meal_extra_services"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "room_type_rates"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "financial_policy_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "tds_rate_override"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "partner_group_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "partner_group_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "room_rates" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "tds_rate" numeric(5,2)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "partner_group" character varying(255)`);
        await queryRunner.query(`DROP TABLE "auth_schema"."vendor_partner_groups"`);
    }

}
