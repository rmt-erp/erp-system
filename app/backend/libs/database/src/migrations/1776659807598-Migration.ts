import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1776659807598 implements MigrationInterface {
    name = 'Migration1776659807598'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "pricing_type" character varying(20) NOT NULL DEFAULT 'default'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "sales_person_ids" text array NOT NULL DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "sales_person_ids"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "pricing_type"`);
    }

}
