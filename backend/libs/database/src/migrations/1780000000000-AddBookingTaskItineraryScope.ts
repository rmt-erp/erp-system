import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Section tasks ("Assign Task" on the Itinerary tab) now remember which half of the tab they were assigned from:
 * the 'main' itinerary or the 'additional' booking itinerary. Existing tasks stay NULL (read as 'main'), except the
 * automatic "Additional booking" tasks, which are moved to 'additional'.
 */
export class AddBookingTaskItineraryScope1780000000000 implements MigrationInterface {
    name = 'AddBookingTaskItineraryScope1780000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "itinerary_scope" character varying(12)`);
        await queryRunner.query(
            `UPDATE "booking_schema"."booking_tasks" SET "itinerary_scope" = 'additional' WHERE "section" IS NOT NULL AND "description" LIKE 'ADDITIONAL BOOKING (version%'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "itinerary_scope"`);
    }
}
