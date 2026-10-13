import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Invoice tracking on the Bookings list / Department Dashboard table.
 *
 *   invoice_status     — NULL (nothing yet) | 'sent' | 'payment_received'
 *   invoice_date       — date the invoice was issued
 *   invoice_sent_date  — date the invoice was sent to the customer
 *
 * Purely additive and safe to run more than once.
 */
export class AddBookingInvoiceTracking1792400000000 implements MigrationInterface {
    name = 'AddBookingInvoiceTracking1792400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "invoice_status" character varying(30)`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "invoice_date" date`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "invoice_sent_date" date`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "invoice_sent_date"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "invoice_date"`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "invoice_status"`);
    }
}