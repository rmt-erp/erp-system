import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Turns booking tasks (Communication tab on the booking detail page) into a
 * small per-task chat:
 *
 *  • booking_tasks.department_ids / department_names (jsonb) — a task is now
 *    routed to one or MORE departments instead of carrying a typed title.
 *    `title` stays (NOT NULL) and is auto-filled from the department names, so
 *    every existing read of `title` — notifications, emails, old rows —
 *    keeps working.
 *  • booking_tasks.assignees (jsonb) — one or MORE assigned users, each stored
 *    as { id, name, email } (denormalised, same approach as the existing
 *    assignee_* columns, which stay and mirror the FIRST assignee for
 *    backwards compatibility). Existing single-assignee tasks are
 *    back-filled into the new array — nothing is lost.
 *  • booking_tasks.resolved_by_id / resolved_by_name — who marked it resolved.
 *  • booking_task_replies — the chat thread on each task (messages plus
 *    small "system" lines such as "X marked this task as resolved").
 *    Deleting a task cascades to its replies.
 *
 * `due_date` is left in place (nullable) — the form no longer asks for it,
 * but old rows keep their value.
 */
export class BookingTaskDepartmentsAssigneesReplies1790600000000 implements MigrationInterface {
    name = 'BookingTaskDepartmentsAssigneesReplies1790600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "department_ids" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "department_names" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "assignees" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "resolved_by_id" uuid`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD COLUMN IF NOT EXISTS "resolved_by_name" character varying`);

        // Back-fill: carry every existing single assignee into the new array.
        await queryRunner.query(`
            UPDATE "booking_schema"."booking_tasks"
            SET "assignees" = jsonb_build_array(jsonb_build_object(
                'id', "assignee_id",
                'name', COALESCE("assignee_name", "assignee_email", ''),
                'email', "assignee_email"
            ))
            WHERE "assignee_id" IS NOT NULL AND "assignees" = '[]'::jsonb
        `);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_task_replies" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "task_id" uuid NOT NULL,
                "booking_id" uuid NOT NULL,
                "kind" character varying NOT NULL DEFAULT 'message',
                "message" text NOT NULL,
                "author_id" uuid,
                "author_name" character varying,
                "author_email" character varying,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_task_replies_id" PRIMARY KEY ("id"),
                CONSTRAINT "FK_booking_task_replies_task" FOREIGN KEY ("task_id")
                    REFERENCES "booking_schema"."booking_tasks"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_task_replies_task_id" ON "booking_schema"."booking_task_replies" ("task_id")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_task_replies_booking_id" ON "booking_schema"."booking_task_replies" ("booking_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_task_replies_booking_id"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_task_replies_task_id"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_task_replies"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "resolved_by_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "resolved_by_id"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "assignees"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "department_names"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN IF EXISTS "department_ids"`);
    }
}