import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds booking_task_views — one row per (task, user) recording when that user
 * last opened the task's chat. Powers the "My Tasks" navbar item: it blinks
 * while the signed-in user has tasks with activity they haven't looked at yet.
 * Deleting a task cascades to its view rows.
 */
export class BookingTaskViews1790900000000 implements MigrationInterface {
    name = 'BookingTaskViews1790900000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_task_views" (
                "task_id" uuid NOT NULL,
                "user_id" uuid NOT NULL,
                "last_seen_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_task_views" PRIMARY KEY ("task_id", "user_id"),
                CONSTRAINT "FK_booking_task_views_task" FOREIGN KEY ("task_id")
                    REFERENCES "booking_schema"."booking_tasks"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_task_views_user_id" ON "booking_schema"."booking_task_views" ("user_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_task_views_user_id"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_task_views"`);
    }
}