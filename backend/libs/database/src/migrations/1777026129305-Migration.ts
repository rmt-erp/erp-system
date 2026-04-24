import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777026129305 implements MigrationInterface {
    name = 'Migration1777026129305'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."sales_persons" ADD "image_url" character varying(1000)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."sales_persons" ADD "resource_urls" text array NOT NULL DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."sales_persons" DROP COLUMN "resource_urls"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."sales_persons" DROP COLUMN "image_url"`);
    }

}
