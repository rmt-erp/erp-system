import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Memo tab on the booking page: booking_schema.booking_memos.
 * Idempotent (IF NOT EXISTS), so it is safe on a database where TypeORM synchronize already created the table.
 */
export class BookingMemos1795000000000 implements MigrationInterface {
    name = 'BookingMemos1795000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_memos" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "booking_id" uuid NOT NULL,
                "title" character varying(200) NOT NULL,
                "text" text NOT NULL,
                "author_id" uuid,
                "author_name" character varying,
                "author_email" character varying,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_memos_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_booking_memos_booking_id" ON "booking_schema"."booking_memos" ("booking_id")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_memos_booking_id"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_memos"`);
    }
}
