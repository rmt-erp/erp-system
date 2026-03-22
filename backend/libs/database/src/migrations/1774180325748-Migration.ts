import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1774180325748 implements MigrationInterface {
    name = 'Migration1774180325748'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Drop existing FKs first
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP CONSTRAINT IF EXISTS "FK_70bf112f39f9e1469a1af5eaf01"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP CONSTRAINT IF EXISTS "FK_be496821fa94d8681def1e151dd"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP CONSTRAINT IF EXISTS "FK_3470583d8de8e4a514551f04fee"`);

        // Create audit log type and table
        await queryRunner.query(`CREATE TYPE "setting_schema"."audit_log_action_type_enum" AS ENUM('CREATE', 'UPDATE', 'DELETE', 'EXPORT', 'APPROVE', 'REJECT')`);
        await queryRunner.query(`
            CREATE TABLE "setting_schema"."audit_log" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "user_name" character varying,
                "role" character varying,
                "action_type" "setting_schema"."audit_log_action_type_enum" NOT NULL,
                "entity_type" character varying NOT NULL,
                "entity_id" character varying,
                "before_state" jsonb,
                "after_state" jsonb,
                "metadata" jsonb,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_07fefa57f7f5ab8fc3f52b3ed0b" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE INDEX "IDX_2ad7930a7c2af80585c8c1b770" ON "setting_schema"."audit_log" ("created_at")`);
        await queryRunner.query(`CREATE INDEX "IDX_58ed265de38e74f103f7dde6c1" ON "setting_schema"."audit_log" ("action_type")`);
        await queryRunner.query(`CREATE INDEX "IDX_43fef0ec7f613c19c612fffe62" ON "setting_schema"."audit_log" ("entity_type", "entity_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_cb11bd5b662431ea0ac455a27d" ON "setting_schema"."audit_log" ("user_id")`);

        // Financial policy table
        await queryRunner.query(`
            CREATE TABLE "financial_policy" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "fiscal_year_id" uuid,
                "tds_rate" numeric(5,2) NOT NULL DEFAULT '15',
                "vat_rate" numeric(5,2) NOT NULL DEFAULT '13',
                "tds_auto_calculate" boolean NOT NULL DEFAULT true,
                "vat_auto_apply" boolean NOT NULL DEFAULT true,
                "payment_terms_days" integer NOT NULL DEFAULT '30',
                "overdue_alert_days" integer NOT NULL DEFAULT '7',
                "default_commission_pct" numeric(5,2) NOT NULL DEFAULT '10',
                "show_commission_on_invoice" boolean NOT NULL DEFAULT true,
                "commission_type" character varying(20) NOT NULL DEFAULT 'percentage',
                "commission_flat_fee" numeric(10,2) NOT NULL DEFAULT '0',
                "commission_applies_to_vendor" boolean NOT NULL DEFAULT true,
                "commission_applies_to_agent" boolean NOT NULL DEFAULT true,
                "commission_tiers" jsonb,
                "receipt_prefix" character varying NOT NULL DEFAULT 'REC',
                "receipt_fy_code" character varying NOT NULL DEFAULT '2081',
                "receipt_digits" integer NOT NULL DEFAULT '5',
                "invoice_prefix" character varying NOT NULL DEFAULT 'INV',
                "invoice_fy_code" character varying NOT NULL DEFAULT '2081',
                "invoice_digits" integer NOT NULL DEFAULT '5',
                "budget_prefix" character varying NOT NULL DEFAULT 'BUD',
                "budget_fy_code" character varying NOT NULL DEFAULT '2081',
                "budget_digits" integer NOT NULL DEFAULT '5',
                "extra_sales_prefix" character varying NOT NULL DEFAULT 'EX',
                "extra_sales_fy_code" character varying NOT NULL DEFAULT '2081',
                "extra_sales_digits" integer NOT NULL DEFAULT '5',
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_a82b50caf52b45d48ede18807ca" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_21c71d2bed09184e94e96ad01f" ON "financial_policy" ("fiscal_year_id")`);

        // Expense categories
        await queryRunner.query(`
            CREATE TABLE "expense_categories" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(255) NOT NULL,
                "description" character varying(500),
                "is_active" boolean NOT NULL DEFAULT true,
                "sort_order" integer NOT NULL DEFAULT '0',
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP,
                CONSTRAINT "PK_d0ef31e189d9523461215b62775" PRIMARY KEY ("id")
            )
        `);

        // Vendor categories
        await queryRunner.query(`
            CREATE TABLE "inventory_schema"."vendor_categories" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying(255) NOT NULL,
                "sort_order" integer NOT NULL DEFAULT '0',
                "is_active" boolean NOT NULL DEFAULT true,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP,
                CONSTRAINT "PK_fccd387a978fa4c884eac41aff4" PRIMARY KEY ("id")
            )
        `);

        // ----------------------------
        // Insert missing vendor categories for existing vendors
        await queryRunner.query(`
            INSERT INTO "inventory_schema"."vendor_categories" ("id", "name", "sort_order", "is_active", "created_at", "updated_at")
            SELECT DISTINCT category_id, 'Unknown Category', 0, TRUE, now(), now()
            FROM "auth_schema"."vendors"
            WHERE category_id IS NOT NULL
              AND category_id NOT IN (SELECT id FROM "inventory_schema"."vendor_categories")
        `);
        // ----------------------------

        // Re-add foreign keys
        await queryRunner.query(`
            ALTER TABLE "financial_policy"
            ADD CONSTRAINT "FK_21c71d2bed09184e94e96ad01fd"
            FOREIGN KEY ("fiscal_year_id") REFERENCES "setting_schema"."fiscal_years"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);

        await queryRunner.query(`
            ALTER TABLE "auth_schema"."vendors"
            ADD CONSTRAINT "FK_70bf112f39f9e1469a1af5eaf01"
            FOREIGN KEY ("category_id") REFERENCES "inventory_schema"."vendor_categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

        await queryRunner.query(`
            ALTER TABLE "auth_schema"."vendors"
            ADD CONSTRAINT "FK_be496821fa94d8681def1e151dd"
            FOREIGN KEY ("financial_policy_id") REFERENCES "financial_policy"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

        await queryRunner.query(`
            ALTER TABLE "auth_schema"."vendor_partner_groups"
            ADD CONSTRAINT "FK_3470583d8de8e4a514551f04fee"
            FOREIGN KEY ("category_id") REFERENCES "inventory_schema"."vendor_categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Standard rollback (drop FKs, tables, and types)
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_partner_groups" DROP CONSTRAINT "FK_3470583d8de8e4a514551f04fee"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP CONSTRAINT "FK_be496821fa94d8681def1e151dd"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP CONSTRAINT "FK_70bf112f39f9e1469a1af5eaf01"`);
        await queryRunner.query(`ALTER TABLE "financial_policy" DROP CONSTRAINT "FK_21c71d2bed09184e94e96ad01fd"`);
        await queryRunner.query(`DROP TABLE "inventory_schema"."vendor_categories"`);
        await queryRunner.query(`DROP TABLE "expense_categories"`);
        await queryRunner.query(`DROP TABLE "financial_policy"`);
        await queryRunner.query(`DROP TABLE "setting_schema"."audit_log"`);
        await queryRunner.query(`DROP TYPE "setting_schema"."audit_log_action_type_enum"`);
    }
}