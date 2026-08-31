import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 1 of the CRM funnel-closing work: lets an Itinerary and a Booking
 * both carry an optional trail back to the Lead/Customer/Quotation that
 * produced them (see backend/apps/api-gateway/src/modules/itinerary and
 * .../bookings). All columns are nullable — existing rows are unaffected
 * and nothing here changes any existing constraint or default.
 */
export class Migration1787208400000 implements MigrationInterface {
    name = 'Migration1787208400000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "lead_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "customer_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "quotation_id" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "customer_name" character varying`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "lead_id" uuid`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD "quotation_id" uuid`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "quotation_id"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN "lead_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "customer_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "quotation_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "customer_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "lead_id"`);
    }

}