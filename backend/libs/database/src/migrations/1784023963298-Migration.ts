import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1784023963298 implements MigrationInterface {
    name = 'Migration1784023963298'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."package_bases" ADD "is_group" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."package_bases" ADD "min_pax_size" integer`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."package_bases" DROP COLUMN "min_pax_size"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."package_bases" DROP COLUMN "is_group"`);
    }

}
