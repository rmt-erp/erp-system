import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cover-page proposal block on bookings, mirroring the itinerary PDF page:
 * "Proposal for" (free text) and "Proposal validity" (date).
 * Safe to run more than once.
 */
export class AddBookingProposalFields1795900000000 implements MigrationInterface {
  name = 'AddBookingProposalFields1795900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "proposal_for" character varying`);
    await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "proposal_validity" date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "proposal_validity"`);
    await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "proposal_for"`);
  }
}