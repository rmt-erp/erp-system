import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Booking itinerary → supplier status rows:
 *   ttl_date            date  NULL   — flights: ticketing time limit
 *   vehicle_assignments jsonb NULL   — transport: [{ vehicleNumber, roadCaptainId, roadCaptainName }, …]
 * Safe to run even if the columns already exist.
 */
export class AddSupplierTtlAndVehicleAssignments1791100000000 implements MigrationInterface {
  name = 'AddSupplierTtlAndVehicleAssignments1791100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."booking_supplier_statuses"
      ADD COLUMN IF NOT EXISTS "ttl_date" date NULL,
      ADD COLUMN IF NOT EXISTS "vehicle_assignments" jsonb NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "booking_schema"."booking_supplier_statuses"
      DROP COLUMN IF EXISTS "vehicle_assignments",
      DROP COLUMN IF EXISTS "ttl_date"
    `);
  }
}