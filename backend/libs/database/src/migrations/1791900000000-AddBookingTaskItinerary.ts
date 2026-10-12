import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Per-itinerary "Send request" on multi-package bookings.
 *
 * Adds booking_tasks.itinerary_id / itinerary_title — which costing package of a
 * multi-package booking a section request was sent for. Both nullable: every
 * existing task keeps NULL (= the whole booking) and behaves exactly as before.
 */
export class AddBookingTaskItinerary1791900000000 implements MigrationInterface {
    name = 'AddBookingTaskItinerary1791900000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "itinerary_id" uuid`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "itinerary_title" character varying`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_tasks_dept_section" ON "booking_schema"."booking_tasks" USING GIN ("department_ids") WHERE "section" IS NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_tasks_dept_section"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "itinerary_title"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "itinerary_id"`);
    }
}