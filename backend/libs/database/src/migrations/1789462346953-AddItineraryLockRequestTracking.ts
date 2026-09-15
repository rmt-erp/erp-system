import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the durable "Verify & Lock request" columns on
 * auth_schema.itineraries that ItineraryService#requestLock /
 * #approveLockRequest / #declineLockRequest and the dashboard "Requests"
 * widget read/write. These were added to itinerary.entity.ts but the
 * migration to actually create them in the database was missing — this
 * fills that gap. Uses IF NOT EXISTS throughout so it's safe to run even
 * if some of these columns were already created by hand.
 */
export class AddItineraryLockRequestTracking1789462346953 implements MigrationInterface {
  name = 'AddItineraryLockRequestTracking1789462346953';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "auth_schema"."itineraries"
        ADD COLUMN IF NOT EXISTS "lock_requested_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "lock_requested_by" uuid,
        ADD COLUMN IF NOT EXISTS "lock_requested_by_name" character varying,
        ADD COLUMN IF NOT EXISTS "lock_request_declined_at" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS "lock_request_declined_by" uuid,
        ADD COLUMN IF NOT EXISTS "lock_request_declined_by_name" character varying,
        ADD COLUMN IF NOT EXISTS "lock_request_decline_reason" text
    `);

    // Speeds up the dashboard widget's "pending requests, recent first"
    // query (WHERE lock_requested_at IS NOT NULL ORDER BY lock_requested_at DESC).
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_itineraries_lock_requested_at"
        ON "auth_schema"."itineraries" ("lock_requested_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_itineraries_lock_requested_at"`);
    await queryRunner.query(`
      ALTER TABLE "auth_schema"."itineraries"
        DROP COLUMN IF EXISTS "lock_requested_at",
        DROP COLUMN IF EXISTS "lock_requested_by",
        DROP COLUMN IF EXISTS "lock_requested_by_name",
        DROP COLUMN IF EXISTS "lock_request_declined_at",
        DROP COLUMN IF EXISTS "lock_request_declined_by",
        DROP COLUMN IF EXISTS "lock_request_declined_by_name",
        DROP COLUMN IF EXISTS "lock_request_decline_reason"
    `);
  }
}