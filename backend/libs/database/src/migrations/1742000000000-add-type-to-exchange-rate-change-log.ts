import { MigrationInterface, QueryRunner } from "typeorm";

export class AddTypeToExchangeRateChangeLog1742000000000
    implements MigrationInterface {
    name = "AddTypeToExchangeRateChangeLog1742000000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "setting_schema"."exchange_rate_change_log"
      ADD COLUMN IF NOT EXISTS "type" character varying(20)
    `);

        await queryRunner.query(`
      UPDATE "setting_schema"."exchange_rate_change_log"
      SET "type" = CASE
        WHEN "previous_rate" = "new_rate" THEN 'fy_set'
        ELSE 'mid_year'
      END
      WHERE "type" IS NULL
    `);

        await queryRunner.query(`
      ALTER TABLE "setting_schema"."exchange_rate_change_log"
      ALTER COLUMN "type" SET DEFAULT 'mid_year'
    `);

        await queryRunner.query(`
      ALTER TABLE "setting_schema"."exchange_rate_change_log"
      ALTER COLUMN "type" SET NOT NULL
    `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "setting_schema"."exchange_rate_change_log"
      DROP COLUMN IF EXISTS "type"
    `);
    }
}
