import { MigrationInterface, QueryRunner } from "typeorm";

export class FinancialPolicyUpdate1773399036284 implements MigrationInterface {
    name = 'FinancialPolicyUpdate1773399036284'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."expense_categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "description" character varying(500), "is_active" boolean NOT NULL DEFAULT true, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_d0ef31e189d9523461215b62775" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" ADD "commission_type" character varying(20) NOT NULL DEFAULT 'percentage'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" ADD "commission_flat_fee" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" ADD "commission_applies_to_vendor" boolean NOT NULL DEFAULT true`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" ADD "commission_applies_to_agent" boolean NOT NULL DEFAULT true`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" ADD "commission_tiers" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" DROP COLUMN "commission_tiers"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" DROP COLUMN "commission_applies_to_agent"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" DROP COLUMN "commission_applies_to_vendor"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" DROP COLUMN "commission_flat_fee"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."financial_policy" DROP COLUMN "commission_type"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."expense_categories"`);
    }

}
