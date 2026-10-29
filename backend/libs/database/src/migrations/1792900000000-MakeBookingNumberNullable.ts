import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Block bookings are created WITHOUT a booking ref number (the "026QT0001"
 * style number). The number is only generated later, the first time the
 * confirmed block booking is amended.
 *
 * So bookings.booking_number must be allowed to be empty:
 *   - the UNIQUE constraint stays (Postgres allows any number of NULLs in a
 *     unique column, so several un-numbered block bookings can coexist)
 *   - every existing row already has a number, so nothing changes for them
 *
 * Purely additive for existing data.
 */
export class MakeBookingNumberNullable1792900000000 implements MigrationInterface {
  name = 'MakeBookingNumberNullable1792900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ALTER COLUMN "booking_number" DROP NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Give any still-unnumbered (block) booking a placeholder so NOT NULL can be restored.
    await queryRunner.query(`
      UPDATE "booking_schema"."bookings"
      SET "booking_number" = 'BLK-' || substr(replace("id"::text, '-', ''), 1, 12)
      WHERE "booking_number" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ALTER COLUMN "booking_number" SET NOT NULL
    `);
  }
}