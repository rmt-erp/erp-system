import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Booking freeze (edit lock).
 *
 *   bookings.is_frozen      boolean, default false — true = read-only for everyone
 *   bookings.frozen_at      when it was last frozen
 *   bookings.frozen_by      user id who froze it
 *   bookings.frozen_by_name display name of that user
 *
 * Only Super Admin / Admin / Administrator / Sales Admin can freeze or
 * unfreeze — see BookingsService#freeze / #unfreeze and hasBookingFreezeRole.
 */
export class AddBookingFreeze1791000000000 implements MigrationInterface {
  name = 'AddBookingFreeze1791000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "is_frozen" boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "frozen_at" timestamptz NULL,
      ADD COLUMN IF NOT EXISTS "frozen_by" uuid NULL,
      ADD COLUMN IF NOT EXISTS "frozen_by_name" varchar NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "frozen_by_name",
      DROP COLUMN IF EXISTS "frozen_by",
      DROP COLUMN IF EXISTS "frozen_at",
      DROP COLUMN IF EXISTS "is_frozen"
    `);
  }
}
