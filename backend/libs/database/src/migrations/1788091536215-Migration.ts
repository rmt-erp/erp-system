import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1788091536215 implements MigrationInterface {
    name = 'Migration1788091536215'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "crm_schema"."lead_sources" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "is_agent_source" boolean NOT NULL DEFAULT false, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_bc885a4409ec70ee5a810dbbd6f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "source_id" uuid`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "source_name" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "agent_id" uuid`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "agent_name" character varying`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "agent_name"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "agent_id"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "source_name"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "source_id"`);
        await queryRunner.query(`DROP TABLE "crm_schema"."lead_sources"`);
    }

}
