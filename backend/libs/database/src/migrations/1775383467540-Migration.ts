import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1775383467540 implements MigrationInterface {
    name = 'Migration1775383467540'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "check_in_time" character varying(10)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "check_out_time" character varying(10)`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "check_out_time"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "check_in_time"`);
    }

}
