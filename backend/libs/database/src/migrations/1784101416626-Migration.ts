import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1784101416626 implements MigrationInterface {
    name = 'Migration1784101416626'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "has_markup" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "markup_percent" numeric(6,2)`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "markup_percent"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "has_markup"`);
    }

}
