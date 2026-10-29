import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Block bookings — tour leader rooms.
 *
 * A block booking already holds a count of single and double/twin rooms.
 * This adds a third count: the number of rooms held for the tour leader(s).
 *
 *   bookings.block_tour_leader_rooms  number of tour leader rooms blocked
 *                                     (every existing row backfills to 0)
 *
 * Purely additive — no existing column is touched.
 */
export class AddBlockTourLeaderRooms1793100000000 implements MigrationInterface {
  name = 'AddBlockTourLeaderRooms1793100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "block_tour_leader_rooms" integer NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "block_tour_leader_rooms"
    `);
  }
}