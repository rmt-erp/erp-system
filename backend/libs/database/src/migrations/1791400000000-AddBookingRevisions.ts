import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Booking revisions — the version history behind "Amend" on a locked booking.
 *
 * Creates booking_schema.booking_revisions only. No existing table or column
 * is touched, so rolling this back (down) cannot affect any other feature.
 */
export class AddBookingRevisions1791400000000 implements MigrationInterface {
  name = 'AddBookingRevisions1791400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "booking_schema"."booking_revisions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "booking_id" uuid NOT NULL,
        "revision_number" integer NOT NULL,
        "kind" character varying(20) NOT NULL DEFAULT 'amendment',
        "scope" character varying(20),
        "amended_day_numbers" jsonb NOT NULL DEFAULT '[]',
        "costing_changed" boolean NOT NULL DEFAULT false,
        "changes" jsonb NOT NULL DEFAULT '{"days":[],"costing":null}',
        "reason" text,
        "created_by" uuid,
        "created_by_name" character varying,
        "snapshot" jsonb NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_booking_revisions_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_booking_revisions_booking_number" UNIQUE ("booking_id", "revision_number")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_booking_revisions_booking_id" ON "booking_schema"."booking_revisions" ("booking_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_revisions_booking_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_revisions"`);
  }
}