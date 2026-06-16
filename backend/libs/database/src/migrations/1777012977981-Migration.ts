import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777012977981 implements MigrationInterface {
    name = 'Migration1777012977981'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "inventory_schema"."road_captains" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "email" character varying(255), "phone" character varying(50), "image_url" character varying(1000), "resource_urls" text array NOT NULL DEFAULT '{}', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_1eb0e059945168461844e8adddf" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "inventory_schema"."vehicle_consultants" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "email" character varying(255), "phone" character varying(50), "image_url" character varying(1000), "resource_urls" text array NOT NULL DEFAULT '{}', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_f1802e254da9f60f1af87981baf" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."vehicle_consultants"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."road_captains"`);
    }

}
