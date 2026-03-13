import { MigrationInterface, QueryRunner } from "typeorm";

export class FinancialPolicy1773397374403 implements MigrationInterface {
    name = 'FinancialPolicy1773397374403'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."financial_policy" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tds_rate" numeric(5,2) NOT NULL DEFAULT '15', "vat_rate" numeric(5,2) NOT NULL DEFAULT '13', "tds_auto_calculate" boolean NOT NULL DEFAULT true, "vat_auto_apply" boolean NOT NULL DEFAULT true, "payment_terms_days" integer NOT NULL DEFAULT '30', "overdue_alert_days" integer NOT NULL DEFAULT '7', "default_commission_pct" numeric(5,2) NOT NULL DEFAULT '10', "show_commission_on_invoice" boolean NOT NULL DEFAULT true, "receipt_prefix" character varying NOT NULL DEFAULT 'REC', "receipt_fy_code" character varying NOT NULL DEFAULT '2081', "receipt_digits" integer NOT NULL DEFAULT '5', "invoice_prefix" character varying NOT NULL DEFAULT 'INV', "invoice_fy_code" character varying NOT NULL DEFAULT '2081', "invoice_digits" integer NOT NULL DEFAULT '5', "budget_prefix" character varying NOT NULL DEFAULT 'BUD', "budget_fy_code" character varying NOT NULL DEFAULT '2081', "budget_digits" integer NOT NULL DEFAULT '5', "extra_sales_prefix" character varying NOT NULL DEFAULT 'EX', "extra_sales_fy_code" character varying NOT NULL DEFAULT '2081', "extra_sales_digits" integer NOT NULL DEFAULT '5', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a82b50caf52b45d48ede18807ca" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."cost_centres" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(20) NOT NULL, "name" character varying(255) NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_e763715211966286b5fc7760192" UNIQUE ("code"), CONSTRAINT "PK_dc8e0e3842bcd1f3b45c598f0f3" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "auth_schema"."cost_centres"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."financial_policy"`);
    }

}
