import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777448489139 implements MigrationInterface {
    name = 'Migration1777448489139'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "service_type" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "fuel_surcharge" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "airport_tax" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."services" ADD "airline_v2" jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."services" DROP COLUMN "airline_v2"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "airport_tax"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "fuel_surcharge"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "service_type"`);
    }

}
