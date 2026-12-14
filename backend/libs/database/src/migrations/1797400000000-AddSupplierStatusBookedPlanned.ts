import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * The Itinerary table's Status cell offers "Booked" (Transport lines) and "Planned" (Guide lines), but
 * booking_supplier_statuses.status only knew pending / confirmed / cancelled, so choosing either failed on the API.
 * This adds the two values to the enum. Purely additive — existing rows and values are untouched.
 *
 * NOTE: ALTER TYPE ... ADD VALUE inside a transaction needs PostgreSQL 12 or newer (same as earlier migrations).
 */
export class AddSupplierStatusBookedPlanned1797400000000 implements MigrationInterface {
    name = 'AddSupplierStatusBookedPlanned1797400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TYPE "booking_schema"."booking_supplier_statuses_status_enum" ADD VALUE IF NOT EXISTS 'booked'`);
        await queryRunner.query(`ALTER TYPE "booking_schema"."booking_supplier_statuses_status_enum" ADD VALUE IF NOT EXISTS 'planned'`);
    }

    public async down(_queryRunner: QueryRunner): Promise<void> {
        // PostgreSQL cannot remove a value from an enum type; 'booked' / 'planned' stay (harmless).
    }
}