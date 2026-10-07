import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Splits "see itineraries" into two levels (same idea as vendors/services):
 *
 *   • `itinerary.lookup` — pick / read itineraries inside other screens (e.g.
 *     creating a booking) WITHOUT the Itinerary menu or pages. Only unlocks
 *     GET /itineraries and GET /itineraries/:id.
 *   • `itinerary.view`   — unchanged behaviour: the full Itinerary pages and
 *     navbar entry (and it also satisfies the lookup endpoints).
 *
 * This migration only inserts the new permission row (so it shows up in
 * Settings → Roles on any install, regardless of whether the permission
 * seeder has run) and relabels `itinerary.view`. It does NOT grant anything —
 * existing roles behave exactly as before; tick the new box per role.
 *
 * Safe to run more than once: the insert is guarded by NOT EXISTS.
 */
export class AddItineraryLookupPermission1791300000000 implements MigrationInterface {
    name = 'AddItineraryLookupPermission1791300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `
            INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action")
            SELECT 'itinerary.lookup'::character varying,
                   'Use Itineraries in Forms (no menu / page access)',
                   'itinerary', 'lookup'
            WHERE NOT EXISTS (
                SELECT 1 FROM "auth_schema"."permissions" WHERE "name" = 'itinerary.lookup'::character varying
            )
            `,
        );
        await queryRunner.query(
            `UPDATE "auth_schema"."permissions"
             SET "display_name" = 'View Itineraries — Full Page & Menu'
             WHERE "name" = 'itinerary.view'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `
            DELETE FROM "auth_schema"."role_permissions"
            WHERE "permission_id" IN (
                SELECT "id" FROM "auth_schema"."permissions" WHERE "name" = 'itinerary.lookup'
            )
            `,
        );
        await queryRunner.query(`DELETE FROM "auth_schema"."permissions" WHERE "name" = 'itinerary.lookup'`);
        await queryRunner.query(
            `UPDATE "auth_schema"."permissions"
             SET "display_name" = 'View Itineraries'
             WHERE "name" = 'itinerary.view'`,
        );
    }
}