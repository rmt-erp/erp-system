import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Merge itineraries feature.
 *
 * Adds a `merged_from` column that records which source itineraries (id +
 * title snapshot) were combined to produce an itinerary created via
 * POST /itineraries/merge. Null on every itinerary that wasn't produced by
 * a merge. See ItineraryService#mergeItineraries.
 */
export class Migration1788500000000 implements MigrationInterface {
    name = 'Migration1788500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "merged_from" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "merged_from"`);
    }
}