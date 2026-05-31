import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1778823557302 implements MigrationInterface {
    name = 'Migration1778823557302'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."guide_roles" DROP COLUMN "capacity"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."guide_roles" ADD "min_capacity" integer`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."guide_roles" ADD "max_capacity" integer`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."guide_roles" DROP COLUMN "max_capacity"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."guide_roles" DROP COLUMN "min_capacity"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."guide_roles" ADD "capacity" integer`);
    }

}
