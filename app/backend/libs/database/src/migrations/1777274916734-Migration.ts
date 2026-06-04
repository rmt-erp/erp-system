import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777274916734 implements MigrationInterface {
    name = 'Migration1777274916734'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "inventory_schema"."guide_staff_members" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "guide_name" character varying(255) NOT NULL, "contact_number" character varying(50), "email" character varying(255), "pan_no" character varying(50), "bank_name" character varying(255), "bank_number" character varying(100), "bank_branch" character varying(255), "service_ids" text array NOT NULL DEFAULT '{}', "role_id" character varying(255), "role_name" character varying(255), "licenses" jsonb NOT NULL DEFAULT '[]', "resources" jsonb NOT NULL DEFAULT '[]', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_0b43d7ae0afbbb2a3b991534b43" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."guide_staff_members"`);
    }

}
