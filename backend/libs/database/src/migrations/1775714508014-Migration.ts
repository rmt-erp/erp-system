import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1775714508014 implements MigrationInterface {
    name = 'Migration1775714508014'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "inventory_schema"."transport_services" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "service_name" character varying(255) NOT NULL, "rate" numeric(10,2) NOT NULL DEFAULT '0', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_c4cdc05cd4bf60722cab6a98022" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "inventory_schema"."transport_partners" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "description" text, "markup_percentage" numeric(6,2) NOT NULL DEFAULT '0', "partner_type" character varying(50) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_ac414330abdcfed48697fddc803" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "inventory_schema"."transport_vendor_rates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vendor_id" uuid NOT NULL, "vehicle_type_id" uuid NOT NULL, "service_id" uuid NOT NULL, "partner_type" character varying(50) NOT NULL, "base_rate" numeric(10,2) NOT NULL, "partner_margin" numeric(6,2) NOT NULL DEFAULT '0', "vehicle_markup" numeric(6,2) NOT NULL DEFAULT '0', "km" numeric(10,2), "total_usd" numeric(10,4) NOT NULL, "pricing_type" character varying(50), "vehicle_type_name" character varying(255), "service_name" character varying(255), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_442a818faa2a60805bac51185bb" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."vehicle_types" ADD "markup_percentage" numeric(6,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "logo_url" character varying(1000)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "partner_type" character varying(50)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" ADD "markup_percentage" numeric(6,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "transport_vendor_rates" jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "transport_vendor_rates"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "markup_percentage"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP COLUMN "partner_type"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "logo_url"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."vehicle_types" DROP COLUMN "markup_percentage"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."transport_vendor_rates"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."transport_partners"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."transport_services"`);
    }

}
