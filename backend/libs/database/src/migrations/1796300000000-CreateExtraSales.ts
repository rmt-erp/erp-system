import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales — extra services sold on top of (or outside) a booking, each with its own EX reference
 * number such as 027EX0001.
 *
 * Purely additive: it only creates one new table and touches nothing that exists. Safe to run more than once.
 */
export class CreateExtraSales1796300000000 implements MigrationInterface {
  name = 'CreateExtraSales1796300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "booking_schema"."extra_sales" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "ex_number" character varying(20) NOT NULL,
        "year" integer NOT NULL,
        "booking_id" uuid,
        "qt_number" character varying(40),
        "brand_id" uuid,
        "company_name" character varying(255),
        "service_date" date,
        "pax_group_name" character varying(255),
        "file_number" character varying(120),
        "agent_name" character varying(255),
        "tour_leader" character varying(255),
        "pax_count" integer,
        "service_items" jsonb NOT NULL DEFAULT '[]',
        "price_basis" character varying(20) NOT NULL DEFAULT 'total',
        "currency" character varying(10) NOT NULL DEFAULT 'USD',
        "unit_price" numeric(14,2) NOT NULL DEFAULT 0,
        "total_amount" numeric(14,2) NOT NULL DEFAULT 0,
        "pax_list" jsonb NOT NULL DEFAULT '[]',
        "status" character varying(20) NOT NULL DEFAULT 'booked',
        "created_by" uuid,
        "created_by_name" character varying(255),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_extra_sales_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_extra_sales_ex_number" UNIQUE ("ex_number")
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_extra_sales_year" ON "booking_schema"."extra_sales" ("year")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_extra_sales_booking_id" ON "booking_schema"."extra_sales" ("booking_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."extra_sales"`);
  }
}