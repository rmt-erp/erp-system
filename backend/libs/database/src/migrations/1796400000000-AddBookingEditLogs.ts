import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Booking edit logs — what every save of the booking Edit page changed (before → after).
 *
 * Creates booking_schema.booking_edit_logs only. No existing table or column
 * is touched, so rolling this back (down) cannot affect any other feature.
 */
export class AddBookingEditLogs1796400000000 implements MigrationInterface {
  name = 'AddBookingEditLogs1796400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "booking_schema"."booking_edit_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "booking_id" uuid NOT NULL,
        "headline" character varying(255) NOT NULL,
        "sections" jsonb NOT NULL DEFAULT '[]',
        "created_by" uuid,
        "created_by_name" character varying,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_booking_edit_logs_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_booking_edit_logs_booking_id" ON "booking_schema"."booking_edit_logs" ("booking_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_edit_logs_booking_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_edit_logs"`);
  }
}