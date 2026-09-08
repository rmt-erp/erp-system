import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds the booking_comments table — the discussion/history thread shown on
 * the booking detail page (Department Dashboard → click a row → Comments
 * tab). One row per posted comment, append-only with author identity
 * denormalized onto the row (see BookingComment entity).
 */
export class Migration1788600000000 implements MigrationInterface {
    name = 'Migration1788600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "booking_schema"."booking_comments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "booking_id" uuid NOT NULL, "message" text NOT NULL, "author_id" uuid, "author_name" character varying, "author_email" character varying, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_booking_comments_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_booking_comments_booking_id" ON "booking_schema"."booking_comments" ("booking_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "booking_schema"."IDX_booking_comments_booking_id"`);
        await queryRunner.query(`DROP TABLE "booking_schema"."booking_comments"`);
    }
}