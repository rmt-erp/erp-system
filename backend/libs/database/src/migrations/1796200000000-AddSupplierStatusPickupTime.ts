import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Per-booking pick-up time of a transport line (Itinerary table → Transport → under the transport name).
 *
 *   pickup_time             — "HH:mm", NULL = use the transport service's own pick-up time
 *   pickup_time_service_id  — the service the time was set for (ignored if the line's service changes)
 *
 * Purely additive and safe to run more than once.
 */
export class AddSupplierStatusPickupTime1796200000000 implements MigrationInterface {
  name = 'AddSupplierStatusPickupTime1796200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."booking_supplier_statuses" ADD COLUMN IF NOT EXISTS "pickup_time" character varying(5)`);
    await queryRunner.query(`ALTER TABLE "booking_schema"."booking_supplier_statuses" ADD COLUMN IF NOT EXISTS "pickup_time_service_id" character varying(64)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "booking_schema"."booking_supplier_statuses" DROP COLUMN IF EXISTS "pickup_time_service_id"`);
    await queryRunner.query(`ALTER TABLE "booking_schema"."booking_supplier_statuses" DROP COLUMN IF EXISTS "pickup_time"`);
  }
}