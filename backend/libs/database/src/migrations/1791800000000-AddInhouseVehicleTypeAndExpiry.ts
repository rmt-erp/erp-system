import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Inventory Setup → In-house Vehicles.
 *
 *   • vehicle_type_id          — the vehicle is now picked from Inventory →
 *                                Vehicle Types instead of typing a free-text name
 *   • blue_book_expiry,
 *     insurance_expiry,
 *     road_tax_expiry,
 *     route_permit_expiry,
 *     pollution_expiry         — document expiry dates. A daily scheduler
 *                                notifies the Transport department as they
 *                                approach, and the dashboard/settings show alerts.
 *
 * The existing "vehicle_name" column is KEPT (and is still what the booking
 * itinerary's vehicle picker reads), so nothing that already works changes.
 * Existing vehicles whose free-text name exactly matches a Vehicle Type name
 * (case-insensitive) are linked to it automatically; the rest keep their
 * legacy name untouched.
 *
 * Safe to run more than once — every statement is guarded.
 */
export class AddInhouseVehicleTypeAndExpiry1791800000000 implements MigrationInterface {
    name = 'AddInhouseVehicleTypeAndExpiry1791800000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "inventory_schema"."inhouse_vehicles"
                ADD COLUMN IF NOT EXISTS "vehicle_type_id" uuid,
                ADD COLUMN IF NOT EXISTS "blue_book_expiry" date,
                ADD COLUMN IF NOT EXISTS "insurance_expiry" date,
                ADD COLUMN IF NOT EXISTS "road_tax_expiry" date,
                ADD COLUMN IF NOT EXISTS "route_permit_expiry" date,
                ADD COLUMN IF NOT EXISTS "pollution_expiry" date
        `);

        // Best-effort backfill: link legacy free-text names to a matching vehicle type.
        await queryRunner.query(`
            UPDATE "inventory_schema"."inhouse_vehicles" v
            SET "vehicle_type_id" = (
                SELECT t."id" FROM "inventory_schema"."vehicle_types" t
                WHERE t."deleted_at" IS NULL
                  AND lower(btrim(t."name")) = lower(btrim(v."vehicle_name"))
                ORDER BY t."sort_order" ASC, t."created_at" ASC
                LIMIT 1
            )
            WHERE v."vehicle_type_id" IS NULL
              AND v."vehicle_name" IS NOT NULL
              AND btrim(v."vehicle_name") <> ''
        `);

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "IDX_inhouse_vehicles_vehicle_type"
            ON "inventory_schema"."inhouse_vehicles" ("vehicle_type_id")
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "inventory_schema"."IDX_inhouse_vehicles_vehicle_type"`);
        await queryRunner.query(`
            ALTER TABLE "inventory_schema"."inhouse_vehicles"
                DROP COLUMN IF EXISTS "pollution_expiry",
                DROP COLUMN IF EXISTS "route_permit_expiry",
                DROP COLUMN IF EXISTS "road_tax_expiry",
                DROP COLUMN IF EXISTS "insurance_expiry",
                DROP COLUMN IF EXISTS "blue_book_expiry",
                DROP COLUMN IF EXISTS "vehicle_type_id"
        `);
    }
}