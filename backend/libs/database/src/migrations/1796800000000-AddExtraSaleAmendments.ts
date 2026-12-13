import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra Sales — amendments.
 *
 * Creates booking_schema.extra_sale_amendments only: one row per amendment request of an extra sale
 * (request → Super Admin approves / declines → the user edits the extra sale → completed, with the before → after log).
 * No existing table or column is touched, so rolling this back (down) cannot affect any other feature.
 * Safe to run more than once. Run it BEFORE restarting the backend.
 */
export class AddExtraSaleAmendments1796800000000 implements MigrationInterface {
  name = 'AddExtraSaleAmendments1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "booking_schema"."extra_sale_amendments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "extra_sale_id" uuid NOT NULL,
        "ex_number" character varying(20) NOT NULL,
        "booking_id" uuid,
        "extra_booking_id" uuid,
        "status" character varying(20) NOT NULL DEFAULT 'pending',
        "reason" text,
        "requested_by" uuid,
        "requested_by_name" character varying(255),
        "approval_task_id" uuid,
        "decided_at" TIMESTAMP WITH TIME ZONE,
        "decided_by" uuid,
        "decided_by_name" character varying(255),
        "decision_note" text,
        "completed_at" TIMESTAMP WITH TIME ZONE,
        "completed_by" uuid,
        "completed_by_name" character varying(255),
        "headline" character varying(255),
        "sections" jsonb NOT NULL DEFAULT '[]',
        "tasks_sent" jsonb NOT NULL DEFAULT '[]',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_extra_sale_amendments_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_extra_sale_amendments_sale" ON "booking_schema"."extra_sale_amendments" ("extra_sale_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_extra_sale_amendments_booking" ON "booking_schema"."extra_sale_amendments" ("booking_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_extra_sale_amendments_extra_booking" ON "booking_schema"."extra_sale_amendments" ("extra_booking_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_extra_sale_amendments_extra_booking"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_extra_sale_amendments_booking"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_extra_sale_amendments_sale"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."extra_sale_amendments"`);
  }
}