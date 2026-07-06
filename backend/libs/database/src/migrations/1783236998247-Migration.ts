import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1783236998247 implements MigrationInterface {
    name = 'Migration1783236998247'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "cover_title" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "cover_subtitle" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pdf_body_html" text`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pdf_body_html"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "cover_subtitle"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "cover_title"`);
    }

}
