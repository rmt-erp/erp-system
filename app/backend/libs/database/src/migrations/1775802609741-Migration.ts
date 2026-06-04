import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1775802609741 implements MigrationInterface {
    name = 'Migration1775802609741'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."vehicle_types" ADD "min_capacity" integer`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."vehicle_types" ADD "max_capacity" integer`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."vehicle_types" DROP COLUMN "max_capacity"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."vehicle_types" DROP COLUMN "min_capacity"`);
    }

}
