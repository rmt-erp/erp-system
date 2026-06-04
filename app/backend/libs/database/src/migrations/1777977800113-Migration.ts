import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777977800113 implements MigrationInterface {
    name = 'Migration1777977800113'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "inventory_schema"."airport_sectors" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "sector_name" character varying(255) NOT NULL, "fuel_surcharge_rate" numeric(10,2) NOT NULL DEFAULT '0', "airport_rate" numeric(10,2) NOT NULL DEFAULT '0', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_ef1ce9a1d45cf363eb505ccafb9" UNIQUE ("sector_name"), CONSTRAINT "PK_f339ce4fefaebd8dbae12190d76" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."airport_sectors"`);
    }

}
