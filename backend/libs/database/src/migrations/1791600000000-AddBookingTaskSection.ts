import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * "Assign Task" on the booking detail page's Itinerary table.
 *
 * Adds booking_tasks.section — which coloured header band (stay, transport,
 * flight, guide, permit, activities, suppliers) a task was assigned from.
 * Nullable: every existing Communication-tab task keeps a NULL section and
 * behaves exactly as before.
 */
export class AddBookingTaskSection1791600000000 implements MigrationInterface {
    name = 'AddBookingTaskSection1791600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "section" character varying(20)`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_tasks_section" ON "booking_schema"."booking_tasks" ("section") WHERE "section" IS NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_tasks_section"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "section"`);
    }
}