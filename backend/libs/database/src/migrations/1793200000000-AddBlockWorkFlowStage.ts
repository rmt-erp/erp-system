import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Block bookings — workflow stage.
 *
 * A block booking now moves through a fixed set of steps after it is created:
 *
 *   created → tasks_assigned → departure_confirmed → qt_generated → handed_over
 *                          ↘ cancelled
 *
 *   bookings.block_stage             the step the block booking is on.
 *                                    NULL for standard bookings.
 *   bookings.block_stage_updated_at  when the stage last changed.
 *   bookings.block_cancel_reason     optional note typed when the departure is cancelled.
 *
 * Existing block bookings are back-filled so nothing already in the system gets stuck:
 *   • status 'cancelled'                       → 'cancelled'
 *   • already confirmed / locked (or beyond)   → 'handed_over'  (they predate this workflow)
 *   • everything else (draft / tentative)      → 'created'
 *
 * Purely additive — no existing column is touched.
 */
export class AddBlockWorkflowStage1793200000000 implements MigrationInterface {
  name = 'AddBlockWorkflowStage1793200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      ADD COLUMN IF NOT EXISTS "block_stage" character varying(30),
      ADD COLUMN IF NOT EXISTS "block_stage_updated_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS "block_cancel_reason" text
    `);

    await queryRunner.query(`
      UPDATE "booking_schema"."bookings"
      SET "block_stage" = CASE
        WHEN "status"::text = 'cancelled' THEN 'cancelled'
        WHEN "status"::text IN ('confirmed', 'partially_paid', 'fully_paid', 'in_progress', 'completed') THEN 'handed_over'
        ELSE 'created'
      END
      WHERE "booking_type" = 'block' AND "block_stage" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."bookings"
      DROP COLUMN IF EXISTS "block_cancel_reason",
      DROP COLUMN IF EXISTS "block_stage_updated_at",
      DROP COLUMN IF EXISTS "block_stage"
    `);
  }
}