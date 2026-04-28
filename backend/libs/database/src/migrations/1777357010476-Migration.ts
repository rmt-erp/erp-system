import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777357010476 implements MigrationInterface {
    name = 'Migration1777357010476'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP CONSTRAINT "UQ_fedfd1aa835d5024a8b6bea99d5"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "activity_code"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "name"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "category"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "location"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "duration_hours"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "product_name" character varying(255) NOT NULL`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "sort_order" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "deleted_at" TIMESTAMP`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "created_at"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "created_at" TIMESTAMP NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "updated_at"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "updated_at" TIMESTAMP NOT NULL DEFAULT now()`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "updated_at"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "created_at"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "deleted_at"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "sort_order"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" DROP COLUMN "product_name"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "duration_hours" numeric(4,2)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "location" character varying`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "category" character varying`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "name" character varying NOT NULL`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD "activity_code" character varying NOT NULL`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."activities" ADD CONSTRAINT "UQ_fedfd1aa835d5024a8b6bea99d5" UNIQUE ("activity_code")`);
    }

}
