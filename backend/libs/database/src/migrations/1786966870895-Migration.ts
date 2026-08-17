import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1786966870895 implements MigrationInterface {
    name = 'Migration1786966870895'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_vouchers_voucher_type_enum" AS ENUM('hotel', 'transfer')`);
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_vouchers_status_enum" AS ENUM('generated', 'sent', 'cancelled')`);
        await queryRunner.query(`CREATE TABLE "booking_schema"."booking_vouchers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "voucher_number" character varying NOT NULL, "booking_id" uuid NOT NULL, "voucher_type" "booking_schema"."booking_vouchers_voucher_type_enum" NOT NULL, "vendor_id" uuid, "day_number" integer, "details" jsonb NOT NULL, "status" "booking_schema"."booking_vouchers_status_enum" NOT NULL DEFAULT 'generated', "pdf_html" text, "sent_at" TIMESTAMP WITH TIME ZONE, "generated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_31b5a480bcec76c9930ddd942a1" UNIQUE ("voucher_number"), CONSTRAINT "PK_68656b1d00398526323cd9d5a8a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_amendments_amendment_type_enum" AS ENUM('date_change', 'pax_change', 'other')`);
        await queryRunner.query(`CREATE TABLE "booking_schema"."booking_amendments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "booking_id" uuid NOT NULL, "amendment_type" "booking_schema"."booking_amendments_amendment_type_enum" NOT NULL, "version_from" integer NOT NULL, "version_to" integer NOT NULL, "changes" jsonb NOT NULL, "reason" text, "requested_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_95cc03f409772531c468b5369df" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_supplier_statuses_supplier_type_enum" AS ENUM('hotel', 'transport', 'guide', 'flight')`);
        await queryRunner.query(`CREATE TYPE "booking_schema"."booking_supplier_statuses_status_enum" AS ENUM('pending', 'confirmed', 'cancelled')`);
        await queryRunner.query(`CREATE TABLE "booking_schema"."booking_supplier_statuses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "booking_id" uuid NOT NULL, "supplier_type" "booking_schema"."booking_supplier_statuses_supplier_type_enum" NOT NULL, "supplier_name" character varying NOT NULL, "vendor_id" uuid, "day_number" integer, "date" date, "status" "booking_schema"."booking_supplier_statuses_status_enum" NOT NULL DEFAULT 'pending', "confirmation_number" character varying, "notes" text, "confirmed_at" TIMESTAMP WITH TIME ZONE, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8ab540d93f83a3f2289971865d8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "version" integer NOT NULL DEFAULT '1'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "version"`);
        await queryRunner.query(`DROP TABLE "booking_schema"."booking_supplier_statuses"`);
        await queryRunner.query(`DROP TYPE "booking_schema"."booking_supplier_statuses_status_enum"`);
        await queryRunner.query(`DROP TYPE "booking_schema"."booking_supplier_statuses_supplier_type_enum"`);
        await queryRunner.query(`DROP TABLE "booking_schema"."booking_amendments"`);
        await queryRunner.query(`DROP TYPE "booking_schema"."booking_amendments_amendment_type_enum"`);
        await queryRunner.query(`DROP TABLE "booking_schema"."booking_vouchers"`);
        await queryRunner.query(`DROP TYPE "booking_schema"."booking_vouchers_status_enum"`);
        await queryRunner.query(`DROP TYPE "booking_schema"."booking_vouchers_voucher_type_enum"`);
    }

}
