import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777531271782 implements MigrationInterface {
    name = 'Migration1777531271782'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "inventory_schema"."airport_taxes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "airport_name" character varying(255) NOT NULL, "tax_markup" numeric(8,2) NOT NULL DEFAULT '0', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_c1bfe6d02f99235de21ea73707c" UNIQUE ("airport_name"), CONSTRAINT "PK_b48cecf19cbb0e005b6f509b937" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "inventory_schema"."fuel_surcharges" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "sector_name" character varying(255) NOT NULL, "surcharge_markup" numeric(8,2) NOT NULL DEFAULT '0', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_7a320fbf4e67661b3c5031c4b2c" UNIQUE ("sector_name"), CONSTRAINT "PK_d435ca18422be6531b774ba942e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."fuel_surcharges"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."airport_taxes"`);
    }

}
