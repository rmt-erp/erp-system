import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Finance module — Phase 1: Chart of Accounts + double-entry journal.
 *
 *   finance_schema.accounts         chart of accounts (tree)
 *   finance_schema.journal_entries  journal headers (draft → posted → reversed)
 *   finance_schema.journal_lines    debit / credit lines, with booking / cost-centre /
 *                                   vendor / customer dimensions
 *
 * Purely additive (new schema, no existing table is touched) and safe to run
 * more than once. The default chart of accounts is seeded by the application
 * on first boot, not here.
 */
export class CreateFinanceSchema1792700000000 implements MigrationInterface {
    name = 'CreateFinanceSchema1792700000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
        await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "finance_schema"`);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "finance_schema"."accounts" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "code" character varying(20) NOT NULL,
                "name" character varying(150) NOT NULL,
                "type" character varying(20) NOT NULL,
                "sub_type" character varying(40),
                "parent_id" uuid,
                "is_group" boolean NOT NULL DEFAULT false,
                "is_active" boolean NOT NULL DEFAULT true,
                "is_system" boolean NOT NULL DEFAULT false,
                "system_key" character varying(50),
                "currency" character varying(5),
                "description" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_finance_accounts" PRIMARY KEY ("id"),
                CONSTRAINT "CHK_finance_accounts_type" CHECK ("type" IN ('asset','liability','equity','revenue','expense')),
                CONSTRAINT "FK_finance_accounts_parent" FOREIGN KEY ("parent_id")
                    REFERENCES "finance_schema"."accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
            )`);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_finance_accounts_code" ON "finance_schema"."accounts" ("code")`);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_finance_accounts_system_key" ON "finance_schema"."accounts" ("system_key") WHERE "system_key" IS NOT NULL`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_accounts_parent" ON "finance_schema"."accounts" ("parent_id")`);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "finance_schema"."journal_entries" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "entry_number" character varying(30) NOT NULL,
                "entry_date" date NOT NULL,
                "fiscal_year_id" uuid,
                "accounting_period_id" uuid,
                "description" character varying(500) NOT NULL,
                "reference" character varying(100),
                "source" character varying(20) NOT NULL DEFAULT 'manual',
                "source_type" character varying(40),
                "source_id" uuid,
                "booking_id" uuid,
                "status" character varying(12) NOT NULL DEFAULT 'draft',
                "currency" character varying(5) NOT NULL,
                "exchange_rate" numeric(18,6) NOT NULL DEFAULT 1,
                "total_debit" numeric(18,2) NOT NULL DEFAULT 0,
                "total_credit" numeric(18,2) NOT NULL DEFAULT 0,
                "reversal_of_id" uuid,
                "reversed_by_id" uuid,
                "posted_at" TIMESTAMP WITH TIME ZONE,
                "posted_by_id" uuid,
                "posted_by_name" character varying(150),
                "created_by_id" uuid,
                "created_by_name" character varying(150),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_finance_journal_entries" PRIMARY KEY ("id"),
                CONSTRAINT "CHK_finance_journal_entries_status" CHECK ("status" IN ('draft','posted','reversed'))
            )`);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_finance_journal_entries_number" ON "finance_schema"."journal_entries" ("entry_number")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_journal_entries_date" ON "finance_schema"."journal_entries" ("entry_date")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_journal_entries_booking" ON "finance_schema"."journal_entries" ("booking_id")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_journal_entries_source" ON "finance_schema"."journal_entries" ("source_type", "source_id")`);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "finance_schema"."journal_lines" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "journal_entry_id" uuid NOT NULL,
                "line_number" integer NOT NULL DEFAULT 1,
                "account_id" uuid NOT NULL,
                "description" character varying(500),
                "debit" numeric(18,2) NOT NULL DEFAULT 0,
                "credit" numeric(18,2) NOT NULL DEFAULT 0,
                "base_debit" numeric(18,2) NOT NULL DEFAULT 0,
                "base_credit" numeric(18,2) NOT NULL DEFAULT 0,
                "booking_id" uuid,
                "cost_centre_id" uuid,
                "vendor_id" uuid,
                "customer_id" uuid,
                "party_name" character varying(200),
                CONSTRAINT "PK_finance_journal_lines" PRIMARY KEY ("id"),
                CONSTRAINT "CHK_finance_journal_lines_amounts" CHECK ("debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0)),
                CONSTRAINT "FK_finance_journal_lines_entry" FOREIGN KEY ("journal_entry_id")
                    REFERENCES "finance_schema"."journal_entries"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_finance_journal_lines_account" FOREIGN KEY ("account_id")
                    REFERENCES "finance_schema"."accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
            )`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_journal_lines_entry" ON "finance_schema"."journal_lines" ("journal_entry_id")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_journal_lines_account" ON "finance_schema"."journal_lines" ("account_id")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_finance_journal_lines_booking" ON "finance_schema"."journal_lines" ("booking_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "finance_schema"."journal_lines"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "finance_schema"."journal_entries"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "finance_schema"."accounts"`);
        await queryRunner.query(`DROP SCHEMA IF EXISTS "finance_schema"`);
    }
}
