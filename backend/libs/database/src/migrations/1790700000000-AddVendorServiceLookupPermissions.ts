import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Splits "see vendors / services" into two levels:
 *
 *   • `vendors.lookup` / `services.lookup` — use vendors & services inside other
 *     screens (itinerary planner, pricing, bookings…) WITHOUT the Vendors /
 *     Services menu or pages. Only unlocks GET /vendors, GET /vendors/:id,
 *     GET /services and GET /services/:id.
 *   • `vendors.view` / `services.view` — unchanged behaviour: the full pages and
 *     the navbar entries (and they also satisfy the lookup endpoints).
 *
 * This migration only inserts the two new permission rows (so they show up in
 * Settings → Roles on any install, regardless of whether the permission seeder
 * has run) and relabels the two existing view permissions so the matrix is
 * self-explanatory. It does NOT grant anything to any role — existing roles
 * behave exactly as before; tick the new box per role in the Roles matrix.
 *
 * Safe to run more than once: inserts are guarded by NOT EXISTS.
 */
export class AddVendorServiceLookupPermissions1790700000000 implements MigrationInterface {
    name = 'AddVendorServiceLookupPermissions1790700000000'

    private static readonly NEW = [
        { name: 'vendors.lookup',  displayName: 'Use Vendors in Forms (no menu / page access)',  module: 'vendors',  action: 'lookup' },
        { name: 'services.lookup', displayName: 'Use Services in Forms (no menu / page access)', module: 'services', action: 'lookup' },
    ];

    private static readonly RELABEL = [
        { name: 'vendors.view',  to: 'View Vendors — Full Page & Menu',  from: 'View Vendors'  },
        { name: 'services.view', to: 'View Services — Full Page & Menu', from: 'View Services' },
    ];

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const p of AddVendorServiceLookupPermissions1790700000000.NEW) {
            await queryRunner.query(
                `
                INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action")
                SELECT $1::character varying, $2, $3, $4
                WHERE NOT EXISTS (
                    SELECT 1 FROM "auth_schema"."permissions" WHERE "name" = $1::character varying
                )
                `,
                [p.name, p.displayName, p.module, p.action],
            );
        }

        for (const r of AddVendorServiceLookupPermissions1790700000000.RELABEL) {
            await queryRunner.query(
                `UPDATE "auth_schema"."permissions" SET "display_name" = $2 WHERE "name" = $1`,
                [r.name, r.to],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const p of AddVendorServiceLookupPermissions1790700000000.NEW) {
            await queryRunner.query(
                `
                DELETE FROM "auth_schema"."role_permissions"
                WHERE "permission_id" IN (
                    SELECT "id" FROM "auth_schema"."permissions" WHERE "name" = $1
                )
                `,
                [p.name],
            );
            await queryRunner.query(
                `DELETE FROM "auth_schema"."permissions" WHERE "name" = $1`,
                [p.name],
            );
        }

        for (const r of AddVendorServiceLookupPermissions1790700000000.RELABEL) {
            await queryRunner.query(
                `UPDATE "auth_schema"."permissions" SET "display_name" = $2 WHERE "name" = $1`,
                [r.name, r.from],
            );
        }
    }
}