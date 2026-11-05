import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Bookings are no longer removed straight away: deleting one moves it to the
 * Trash (soft delete), from where it can be restored or permanently deleted.
 *
 *   - deleted_at       NULL = a normal booking, a timestamp = in the Trash
 *   - deleted_by       user id of whoever trashed it
 *   - deleted_by_name  display name of that user (so the Trash page needs no lookup)
 *
 * Purely additive: every existing booking keeps deleted_at = NULL, so nothing
 * changes for existing data. The UNIQUE constraint on booking_number is left
 * untouched on purpose — a trashed booking keeps its number reserved, so a
 * restore can never collide with a number issued in the meantime.
 */
export class AddBookingSoftDelete1793300000000 implements MigrationInterface {
  name = 'AddBookingSoftDelete1793300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "deleted_by" uuid,
        ADD COLUMN IF NOT EXISTS "deleted_by_name" character varying
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_bookings_deleted_at"
      ON "booking_schema"."bookings" ("deleted_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_bookings_deleted_at"`);
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
        DROP COLUMN IF EXISTS "deleted_by_name",
        DROP COLUMN IF EXISTS "deleted_by",
        DROP COLUMN IF EXISTS "deleted_at"
    `);
  }
}