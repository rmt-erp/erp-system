import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1782715267555 implements MigrationInterface {
    name = 'Migration1782715267555'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "booking_schema"."booking_pdf_images" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "booking_id" uuid NOT NULL, "day_number" integer, "image_url" text NOT NULL, "caption" text, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_97731ae96860545c21b80a91098" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "package_id"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "itinerary_id" uuid NOT NULL`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "itinerary_snapshot" jsonb`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "itinerary_title" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "destination" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "customer_name" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "customer_email" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "customer_phone" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "costing" jsonb`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_intro" text`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_outro" text`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_day_overrides" jsonb NOT NULL DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "show_costing_in_pdf" boolean NOT NULL DEFAULT true`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_html" text`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_generated_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_sent_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_sent_to" jsonb`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_send_count" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TYPE "booking_schema"."bookings_status_enum" RENAME TO "bookings_status_enum_old"`);
        await queryRunner.query(`CREATE TYPE "booking_schema"."bookings_status_enum" AS ENUM('draft', 'tentative', 'confirmed', 'partially_paid', 'fully_paid', 'in_progress', 'completed', 'cancelled')`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ALTER COLUMN "status" TYPE "booking_schema"."bookings_status_enum" USING "status"::"text"::"booking_schema"."bookings_status_enum"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ALTER COLUMN "status" SET DEFAULT 'draft'`);
        await queryRunner.query(`DROP TYPE "booking_schema"."bookings_status_enum_old"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "booking_schema"."bookings_status_enum_old" AS ENUM('tentative', 'confirmed', 'partially_paid', 'fully_paid', 'in_progress', 'completed', 'cancelled')`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ALTER COLUMN "status" TYPE "booking_schema"."bookings_status_enum_old" USING "status"::"text"::"booking_schema"."bookings_status_enum_old"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ALTER COLUMN "status" SET DEFAULT 'tentative'`);
        await queryRunner.query(`DROP TYPE "booking_schema"."bookings_status_enum"`);
        await queryRunner.query(`ALTER TYPE "booking_schema"."bookings_status_enum_old" RENAME TO "bookings_status_enum"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_send_count"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_sent_to"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_sent_at"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_generated_at"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_html"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "show_costing_in_pdf"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_day_overrides"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_outro"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_intro"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "costing"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "customer_phone"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "customer_email"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "customer_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "destination"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "itinerary_title"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "itinerary_snapshot"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "itinerary_id"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "package_id" uuid`);
        await queryRunner.query(`DROP TABLE "booking_schema"."booking_pdf_images"`);
    }

}
