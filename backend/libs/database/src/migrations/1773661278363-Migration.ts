import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773661278363 implements MigrationInterface {
    name = 'Migration1773661278363'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Table - IF NOT EXISTS guard
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS "setting_schema"."currency_fiscal_year" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "fiscal_year_id" uuid NOT NULL, "currency_id" uuid NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_b99ec0e463d6049d4c92b24d982" PRIMARY KEY ("id"))`);

        // Indexes - IF NOT EXISTS guard
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_currency_fiscal_year_fiscal_year_id" ON "setting_schema"."currency_fiscal_year" ("fiscal_year_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_currency_fiscal_year_currency_id" ON "setting_schema"."currency_fiscal_year" ("currency_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_currency_fiscal_year_currency_fiscal" ON "setting_schema"."currency_fiscal_year" ("currency_id", "fiscal_year_id") `);

        // ENUMs - use DO $$ block to skip if already exists
        await queryRunner.query(`
            DO $$ BEGIN
                CREATE TYPE "public"."expense_heads_category_enum" AS ENUM('A—Trip Expenses', 'B—Permits', 'C—Special Permits', 'D—Miscellaneous');
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                CREATE TYPE "public"."expense_heads_unit_enum" AS ENUM('per_day', 'per_night', 'per_meal', 'per_pax', 'per_flight', 'per_trip', 'lump_sum');
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);

        // Table
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS "expense_heads" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(200) NOT NULL, "category" "public"."expense_heads_category_enum" NOT NULL DEFAULT 'A—Trip Expenses', "unit" "public"."expense_heads_unit_enum" NOT NULL DEFAULT 'per_day', "tdsApplicable" boolean NOT NULL DEFAULT false, "tdsRate" numeric(5,2), "isActive" boolean NOT NULL DEFAULT true, "notes" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ac616f54f7f2f96da240293c05a" PRIMARY KEY ("id"))`);

        // Column - skip if already exists
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."currency_setting" ADD "base_currency_id" uuid;
            EXCEPTION
                WHEN duplicate_column THEN null;
            END $$;
        `);

        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);

        // Indexes
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_exchange_rate_change_log_fiscal_year_id" ON "setting_schema"."exchange_rate_change_log" ("fiscal_year_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_exchange_rate_change_log_currency_id" ON "setting_schema"."exchange_rate_change_log" ("currency_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_exchange_rate_change_log_exchange_rate_id" ON "setting_schema"."exchange_rate_change_log" ("exchange_rate_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_exchange_rate_fiscal_year_id" ON "setting_schema"."exchange_rate" ("fiscal_year_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_exchange_rate_currency_id" ON "setting_schema"."exchange_rate" ("currency_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "ux_exchange_rate_fiscal_currency" ON "setting_schema"."exchange_rate" ("fiscal_year_id", "currency_id") `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_currency_setting_base_currency_id" ON "setting_schema"."currency_setting" ("base_currency_id") `);

        // Foreign keys - skip if already exists
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."exchange_rate_change_log" ADD CONSTRAINT "FK_ac137c2ead6fb047af631ccabf3" FOREIGN KEY ("exchange_rate_id") REFERENCES "setting_schema"."exchange_rate"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."exchange_rate" ADD CONSTRAINT "FK_9cc0c5ab693ad206273ca2dadb8" FOREIGN KEY ("currency_id") REFERENCES "setting_schema"."currency"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."exchange_rate" ADD CONSTRAINT "FK_bd036668d766579c1428e34205e" FOREIGN KEY ("fiscal_year_id") REFERENCES "setting_schema"."fiscal_years"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."exchange_rate" ADD CONSTRAINT "FK_22d0b1bbdff7d8ae02c949881d2" FOREIGN KEY ("fiscal_year_id", "currency_id") REFERENCES "setting_schema"."currency_fiscal_year"("fiscal_year_id","currency_id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."currency_setting" ADD CONSTRAINT "FK_43d16edbd505767bb5462427d80" FOREIGN KEY ("base_currency_id") REFERENCES "setting_schema"."currency"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."currency_fiscal_year" ADD CONSTRAINT "FK_e2c66efe58ad8ba84fdec9fbedf" FOREIGN KEY ("currency_id") REFERENCES "setting_schema"."currency"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."currency_fiscal_year" ADD CONSTRAINT "FK_d5d1cdf7f8fee38c592c1f95884" FOREIGN KEY ("fiscal_year_id") REFERENCES "setting_schema"."fiscal_years"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."currency_fiscal_year" DROP CONSTRAINT IF EXISTS "FK_d5d1cdf7f8fee38c592c1f95884"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."currency_fiscal_year" DROP CONSTRAINT IF EXISTS "FK_e2c66efe58ad8ba84fdec9fbedf"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."currency_setting" DROP CONSTRAINT IF EXISTS "FK_43d16edbd505767bb5462427d80"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."exchange_rate" DROP CONSTRAINT IF EXISTS "FK_22d0b1bbdff7d8ae02c949881d2"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."exchange_rate" DROP CONSTRAINT IF EXISTS "FK_bd036668d766579c1428e34205e"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."exchange_rate" DROP CONSTRAINT IF EXISTS "FK_9cc0c5ab693ad206273ca2dadb8"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."exchange_rate_change_log" DROP CONSTRAINT IF EXISTS "FK_ac137c2ead6fb047af631ccabf3"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_currency_setting_base_currency_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."ux_exchange_rate_fiscal_currency"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_exchange_rate_currency_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_exchange_rate_fiscal_year_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_exchange_rate_change_log_exchange_rate_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_exchange_rate_change_log_currency_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_exchange_rate_change_log_fiscal_year_id"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "setting_schema"."currency_setting" DROP COLUMN "base_currency_id";
            EXCEPTION
                WHEN undefined_column THEN null;
            END $$;
        `);
        await queryRunner.query(`DROP TABLE IF EXISTS "expense_heads"`);
        await queryRunner.query(`DROP TYPE IF EXISTS "public"."expense_heads_unit_enum"`);
        await queryRunner.query(`DROP TYPE IF EXISTS "public"."expense_heads_category_enum"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."ux_currency_fiscal_year_currency_fiscal"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_currency_fiscal_year_currency_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "setting_schema"."idx_currency_fiscal_year_fiscal_year_id"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "setting_schema"."currency_fiscal_year"`);
    }
}