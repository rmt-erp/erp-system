import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cover-page proposal block on itineraries: "Proposal for" (free text) and
 * "Proposal validity" (date). Safe to run more than once.
 */
export class AddItineraryProposalFields1795800000000 implements MigrationInterface {
  name = 'AddItineraryProposalFields1795800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD COLUMN IF NOT EXISTS "proposal_for" character varying`);
    await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD COLUMN IF NOT EXISTS "proposal_validity" date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN IF EXISTS "proposal_validity"`);
    await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN IF EXISTS "proposal_for"`);
  }
}