import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1775472754617 implements MigrationInterface {
    name = 'Migration1775472754617'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "inventory_schema"."sales_persons" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "email" character varying(255), "phone" character varying(50), "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_ca0370927a4add197b8cd49092d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "agency_address" text`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "contact_person" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "contact_number" character varying(50)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "email_id" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "invoicing_email_id" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "invoicing_currency" character varying(10) NOT NULL DEFAULT 'USD'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "credit_facility" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "credit_terms" character varying(500)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "invoicing_terms" text`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "payment_terms" text`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "invoicing_company" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" ADD "sales_person_id" uuid`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "sales_person_id"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "invoicing_company"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "payment_terms"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "invoicing_terms"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "credit_terms"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "credit_facility"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "invoicing_currency"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "invoicing_email_id"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "email_id"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "contact_number"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "contact_person"`);
        await queryRunner.query(`ALTER TABLE "inventory_schema"."agents" DROP COLUMN "agency_address"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."sales_persons"`);
    }

}
