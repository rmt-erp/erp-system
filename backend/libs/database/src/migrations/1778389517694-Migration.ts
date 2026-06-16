import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1778389517694 implements MigrationInterface {
    name = 'Migration1778389517694'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."itineraries" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "title" character varying(255) NOT NULL, "destination" character varying(500), "start_date" date NOT NULL, "end_date" date NOT NULL, "total_days" integer NOT NULL DEFAULT '1', "total_nights" integer NOT NULL DEFAULT '0', "status" character varying(30) NOT NULL DEFAULT 'draft', "days" jsonb NOT NULL DEFAULT '[]', "reservations" jsonb NOT NULL DEFAULT '[]', "noteLists" jsonb NOT NULL DEFAULT '[]', "untitledSections" jsonb NOT NULL DEFAULT '[]', "currency" character varying(10) NOT NULL DEFAULT 'NPR', "notes" text, "created_by" character varying(255), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_9c5db87d0f85f56e4466ae09a38" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."airport_sectors" DROP COLUMN "fuel_surcharge_rate"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."airport_sectors" DROP COLUMN "airport_rate"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."airport_sectors" DROP COLUMN "base_fare_rate"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."airport_sectors" ADD "base_fare_rate" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."airport_sectors" ADD "airport_rate" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."airport_sectors" ADD "fuel_surcharge_rate" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`DROP TABLE "auth_schema"."itineraries"`);
    }

}
