import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bookings — the tour leader name(s) typed into the Itinerary table's Guide column, per day and per tour leader.
 * One jsonb column, `{ "<day number>": ["name of tour leader 1", "name of tour leader 2"] }`. Additive and safe to run
 * more than once. Run it BEFORE restarting the backend.
 */
export class AddBookingTourLeaderAssignments1796700000000 implements MigrationInterface {
  name = 'AddBookingTourLeaderAssignments1796700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "tour_leader_assignments" jsonb NOT NULL DEFAULT '{}'::jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "tour_leader_assignments"`);
  }
}