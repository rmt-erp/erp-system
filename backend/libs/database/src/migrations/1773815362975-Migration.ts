import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773815362975 implements MigrationInterface {
    name = 'Migration1773815362975'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."vendors" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "category_id" uuid NOT NULL, "partner_group" character varying(255), "name" character varying(255) NOT NULL, "code" character varying(20) NOT NULL, "contact_person" character varying(255), "position" character varying(50), "phone" character varying(50), "whatsapp" character varying(50), "email" character varying(255), "city" character varying(100), "address" text, "star_rating" integer, "vat_pan" character varying(50), "tds_applicable" boolean NOT NULL DEFAULT false, "tds_rate" numeric(5,2), "bank_name" character varying(255), "account_number" character varying(100), "contract_start" date, "contract_end" date, "payment_terms" character varying(50), "currency" character varying(10) NOT NULL DEFAULT 'NPR', "internal_rating" integer, "room_rates" jsonb, "single_supplement_pct" numeric(5,2), "extra_bed_rate" numeric(10,2), "foc_every_n_rooms" integer, "additional_products" jsonb, "doc_pan_vat" character varying(500), "doc_company_reg" character varying(500), "doc_tax_clearance" character varying(500), "doc_master_agreement" character varying(500), "doc_business_license" character varying(500), "status" character varying(20) NOT NULL DEFAULT 'pending', "tier" character varying(20) NOT NULL DEFAULT 'Primary', "notes" text, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_1127015587ca66797a569381717" UNIQUE ("code"), CONSTRAINT "PK_9c956c9797edfae5c6ddacc4e6e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD CONSTRAINT "FK_70bf112f39f9e1469a1af5eaf01" FOREIGN KEY ("category_id") REFERENCES "auth_schema"."vendor_categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP CONSTRAINT "FK_70bf112f39f9e1469a1af5eaf01"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "auth_schema"."vendors"`);
    }

}
