import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Grants the `admin` role the itinerary Verify & Lock / Unlock permission.
 *
 * config/permissions.yml has listed `itinerary.unlock` (displayName
 * "Verify, Lock & Unlock Itineraries") under the `admin` role for a while
 * now, but the permission-seeder (see
 * libs/auth/src/services/permission-seeder.service.ts#seedRoles) only ever
 * assigned a role's *default* permission set the first time that role's
 * row was created. `admin` already existed in the database from before
 * `itinerary.unlock` was added to the yaml (it's one of the original,
 * "kept from original config" system roles), so every re-run of the
 * seeder just logged "permissions preserved" and never actually granted
 * it — Admin/Administrator users could never Verify & Lock or Unlock an
 * itinerary, only request it (the Sales/Travel Consultant flow), while
 * Super Admin worked the whole time only because PermissionsGuard and
 * ItineraryService#canUnlockItinerary special-case and bypass for
 * `super_admin` specifically.
 *
 * This is exactly the same class of gap the 1788600000001 migration
 * already fixed for `sales_agent`/`sales_manager` — `admin` was simply
 * missed at the time. Fixed properly going forward too: the seeder now
 * also syncs missing permissions into existing *system* roles (see
 * permission-seeder.service.ts), but this migration is what actually
 * patches already-deployed databases without anyone needing to remember
 * to re-run the seed script by hand.
 *
 * Also grants `itinerary.import` and `itinerary.merge`, the other two
 * itinerary permissions introduced alongside `itinerary.unlock` that
 * `admin` is listed as holding in config/permissions.yml but — for the
 * same reason — never actually received.
 *
 * Safe to run more than once and safe if the role/permission rows are
 * absent (e.g. a fresh install whose seeder already applied the current
 * YAML): every insert is guarded by a NOT EXISTS check.
 */
export class GrantAdminItineraryUnlock1789500000000 implements MigrationInterface {
    name = 'GrantAdminItineraryUnlock1789500000000'

    private static readonly GRANTS: Array<{ role: string; permissions: string[] }> = [
        { role: 'admin', permissions: ['itinerary.unlock', 'itinerary.import', 'itinerary.merge'] },
    ];

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const grant of GrantAdminItineraryUnlock1789500000000.GRANTS) {
            for (const permission of grant.permissions) {
                await queryRunner.query(
                    `
                    INSERT INTO "auth_schema"."role_permissions" ("role_id", "permission_id")
                    SELECT r.id, p.id
                    FROM "auth_schema"."roles" r, "auth_schema"."permissions" p
                    WHERE r.name = $1
                      AND p.name = $2
                      AND NOT EXISTS (
                        SELECT 1 FROM "auth_schema"."role_permissions" rp
                        WHERE rp.role_id = r.id AND rp.permission_id = p.id
                      )
                    `,
                    [grant.role, permission],
                );
            }
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Non-destructive by design: only revoke exactly the grants this
        // migration added, never any permission an admin may have
        // additionally assigned by hand in the interim.
        for (const grant of GrantAdminItineraryUnlock1789500000000.GRANTS) {
            for (const permission of grant.permissions) {
                await queryRunner.query(
                    `
                    DELETE FROM "auth_schema"."role_permissions" rp
                    USING "auth_schema"."roles" r, "auth_schema"."permissions" p
                    WHERE rp.role_id = r.id
                      AND rp.permission_id = p.id
                      AND r.name = $1
                      AND p.name = $2
                    `,
                    [grant.role, permission],
                );
            }
        }
    }
}