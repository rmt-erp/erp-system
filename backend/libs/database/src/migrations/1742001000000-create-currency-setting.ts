import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCurrencySetting1742001000000 implements MigrationInterface {
    name = "CreateCurrencySetting1742001000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "setting_schema"."currency_setting" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "per_budget_rate_freeze" boolean NOT NULL DEFAULT true,
        "invoice_display_currency" character varying(40) NOT NULL DEFAULT 'per_customer_m2',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_currency_setting_id" PRIMARY KEY ("id")
      )
    `);

        await queryRunner.query(`
      INSERT INTO "setting_schema"."currency_setting" (
        "per_budget_rate_freeze",
        "invoice_display_currency"
      )
      SELECT true, 'per_customer_m2'
      WHERE NOT EXISTS (
        SELECT 1 FROM "setting_schema"."currency_setting"
      )
    `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      DROP TABLE IF EXISTS "setting_schema"."currency_setting"
    `);
    }
}