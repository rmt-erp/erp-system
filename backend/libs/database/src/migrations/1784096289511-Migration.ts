import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1784096289511 implements MigrationInterface {
    name = 'Migration1784096289511'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "agent_id" uuid`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "agent_name" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "booking_file_name" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pax_size" integer NOT NULL DEFAULT '1'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "pax_details" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "room_assignments" jsonb NOT NULL DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "room_assignments"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pax_details"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "pax_size"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "booking_file_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "agent_name"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "agent_id"`);
    }

}
