import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1776833903607 implements MigrationInterface {
    name = 'Migration1776833903607'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "setting_schema"."company_bank_account" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "company_id" uuid NOT NULL, "bank_name" character varying(255) NOT NULL, "account_number" character varying(255) NOT NULL, "account_name" character varying(255) NOT NULL, "branch_name" character varying(255), "branch_address" character varying(255), "swift_code" character varying(255), "currency" character varying(3) NOT NULL DEFAULT 'NPR', "is_default" boolean NOT NULL DEFAULT false, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_270b08267d7ad93ae3e4d495cbd" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b64d4dc6eab8aa586c939db6af" ON "setting_schema"."company_bank_account" ("company_id") WHERE is_default = true`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."company" ADD "logo_url" character varying(500)`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."company_bank_account" ADD CONSTRAINT "FK_5a32a3960e39a5d7e7ade60472b" FOREIGN KEY ("company_id") REFERENCES "setting_schema"."company"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."company_bank_account" DROP CONSTRAINT "FK_5a32a3960e39a5d7e7ade60472b"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."company" DROP COLUMN "logo_url"`);
        await queryRunner.query(`DROP INDEX "setting_schema"."IDX_b64d4dc6eab8aa586c939db6af"`);
        await queryRunner.query(`DROP TABLE "setting_schema"."company_bank_account"`);
    }

}
