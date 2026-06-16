import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1779358984047 implements MigrationInterface {
    name = 'Migration1779358984047'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "vehicles" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "road_captain_ids" jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "road_captain_names" jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "road_captain_names"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "road_captain_ids"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "vehicles"`);
    }

}
