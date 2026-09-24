import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Converts the booking_comments table (a plain discussion thread on the
 * booking detail page) into booking_tasks — a proper to-do list per booking,
 * with a title, status, priority, due date and assignee, on top of the
 * free-text body every comment already had (renamed to `description`).
 *
 * Existing comments are preserved as tasks: each row keeps its old message
 * as `description`, gets a generated `title` from the start of that message,
 * and defaults to status 'todo' / priority 'medium' with no due date or
 * assignee — nothing is deleted.
 */
export class ConvertBookingCommentsToTasks1790200000000 implements MigrationInterface {
    name = 'ConvertBookingCommentsToTasks1790200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_tasks_status_enum" AS ENUM('todo', 'in_progress', 'done', 'cancelled')`);
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_tasks_priority_enum" AS ENUM('low', 'medium', 'high', 'urgent')`);

        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_comments" RENAME TO "booking_tasks"`);
        // The old index may not exist on every environment (e.g. if it was
        // dropped manually or never created outside of migrations), so
        // rename it if present and otherwise just create it fresh.
        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM pg_class c
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE c.relname = 'IDX_booking_comments_booking_id'
                      AND n.nspname = 'booking_schema'
                ) THEN
                    ALTER INDEX "booking_schema"."IDX_booking_comments_booking_id" RENAME TO "IDX_booking_tasks_booking_id";
                ELSE
                    CREATE INDEX IF NOT EXISTS "IDX_booking_tasks_booking_id" ON "booking_schema"."booking_tasks" ("booking_id");
                END IF;
            END $$;
        `);

        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" RENAME COLUMN "message" TO "description"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ALTER COLUMN "description" DROP NOT NULL`);

        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "title" character varying`);
        await queryRunner.query(`UPDATE "booking_schema"."booking_tasks" SET "title" = COALESCE(NULLIF(left("description", 80), ''), 'Untitled task')`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ALTER COLUMN "title" SET NOT NULL`);

        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "status" "booking_schema"."booking_tasks_status_enum" NOT NULL DEFAULT 'todo'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "priority" "booking_schema"."booking_tasks_priority_enum" NOT NULL DEFAULT 'medium'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "due_date" date`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "assignee_id" uuid`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "assignee_name" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "assignee_email" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ADD "completed_at" TIMESTAMP WITH TIME ZONE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "completed_at"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "assignee_email"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "assignee_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "assignee_id"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "due_date"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "priority"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "status"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" DROP COLUMN "title"`);

        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" ALTER COLUMN "description" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" RENAME COLUMN "description" TO "message"`);

        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM pg_class c
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE c.relname = 'IDX_booking_tasks_booking_id'
                      AND n.nspname = 'booking_schema'
                ) THEN
                    ALTER INDEX "booking_schema"."IDX_booking_tasks_booking_id" RENAME TO "IDX_booking_comments_booking_id";
                ELSE
                    CREATE INDEX IF NOT EXISTS "IDX_booking_comments_booking_id" ON "booking_schema"."booking_tasks" ("booking_id");
                END IF;
            END $$;
        `);
        await queryRunner.query(`ALTER TABLE "booking_schema"."booking_tasks" RENAME TO "booking_comments"`);

        await queryRunner.query(`DROP TYPE "booking_schema"."booking_tasks_priority_enum"`);
        await queryRunner.query(`DROP TYPE "booking_schema"."booking_tasks_status_enum"`);
    }
}