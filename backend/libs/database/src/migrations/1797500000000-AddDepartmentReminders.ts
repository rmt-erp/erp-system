import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds booking_schema.department_reminders — recurring, department-wide reminders that are not tied
 * to any booking. The first user is the Transport department's monthly "Transport allocation
 * reminder" (kind = 'transport_allocation', one row per month: period = 'YYYY-MM').
 *
 * UNIQUE (kind, period) makes the 10th-of-the-month scheduler idempotent: running it twice in the
 * same month can never create (or notify) a second reminder.
 *
 * Purely additive — no existing table is touched.
 */
export class AddDepartmentReminders1797500000000 implements MigrationInterface {
    name = 'AddDepartmentReminders1797500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."department_reminders" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "kind" character varying(60) NOT NULL,
                "period" character varying(7) NOT NULL,
                "title" character varying NOT NULL,
                "message" text,
                "resolved_at" TIMESTAMP WITH TIME ZONE,
                "resolved_by_id" uuid,
                "resolved_by_name" character varying,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_department_reminders" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_department_reminders_kind_period" UNIQUE ("kind", "period")
            )
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."department_reminders"`);
    }
}