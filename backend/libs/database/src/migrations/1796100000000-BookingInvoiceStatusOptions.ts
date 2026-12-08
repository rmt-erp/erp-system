import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Invoice dropdown on the Bookings list now offers: bank · invoice_prepared · invoice_sent ·
 * invoice_not_prepared · payment_received · locally_paid.
 *
 * The old option 'sent' no longer exists, so existing rows holding it become 'invoice_sent'.
 * 'payment_received' is unchanged. The column is plain varchar(30) — no schema change.
 * Safe to run more than once.
 */
export class BookingInvoiceStatusOptions1796100000000 implements MigrationInterface {
  name = 'BookingInvoiceStatusOptions1796100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "booking_schema"."bookings" SET "invoice_status" = 'invoice_sent' WHERE "invoice_status" = 'sent'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Best effort: only 'invoice_sent' maps back to an old value; the new-only options cannot be restored.
    await queryRunner.query(`UPDATE "booking_schema"."bookings" SET "invoice_status" = 'sent' WHERE "invoice_status" = 'invoice_sent'`);
  }
}