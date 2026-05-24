import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1779621302869 implements MigrationInterface {
    name = 'Migration1779621302869'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "fiscal_year_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."services" ADD "fiscal_year_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "fiscal_year_id" uuid`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        const backfill = `
            DO $$
            DECLARE
                active_fy_id UUID;
            BEGIN
                SELECT id INTO active_fy_id
                FROM setting_schema.fiscal_years
                WHERE is_active = true
                ORDER BY start_date_ad DESC
                LIMIT 1;

                IF active_fy_id IS NULL THEN
                    SELECT id INTO active_fy_id
                    FROM setting_schema.fiscal_years
                    ORDER BY start_date_ad DESC
                    LIMIT 1;
                END IF;

                IF active_fy_id IS NOT NULL THEN
                    UPDATE auth_schema.vendors      SET fiscal_year_id = active_fy_id WHERE fiscal_year_id IS NULL;
                    UPDATE auth_schema.services     SET fiscal_year_id = active_fy_id WHERE fiscal_year_id IS NULL;
                    UPDATE auth_schema.itineraries  SET fiscal_year_id = active_fy_id WHERE fiscal_year_id IS NULL;
                END IF;
            END $$
        `;
        await queryRunner.query(backfill);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "fiscal_year_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."services" DROP COLUMN "fiscal_year_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "fiscal_year_id"`);
    }

}
