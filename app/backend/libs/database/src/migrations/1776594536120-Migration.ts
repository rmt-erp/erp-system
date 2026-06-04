import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1776594536120 implements MigrationInterface {
    name = 'Migration1776594536120'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" RENAME COLUMN "selected_inventory_vendor_id" TO "selectedInventoryVendorId"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "selectedInventoryVendorId"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "selectedInventoryVendorId" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "selectedInventoryVendorId"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "selectedInventoryVendorId" uuid`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" RENAME COLUMN "selectedInventoryVendorId" TO "selected_inventory_vendor_id"`);
    }

}
