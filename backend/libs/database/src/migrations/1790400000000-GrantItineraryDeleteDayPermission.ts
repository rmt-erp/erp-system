import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Introduces `itinerary.deleteDay` — gates deleting a single day out of an
 * itinerary's plan (renumbering the days after it and adjusting the trip
 * length/end date to match), distinct from `itinerary.delete` which removes
 * the whole itinerary record. Restricted to admin-tier roles (Super Admin /
 * Admin / Administrator) — see ADMIN_TIER_IMPLIED_PERMISSIONS in
 * libs/auth/src/utils/role-access.ts and ItineraryService#canDeleteDay.
 *
 * This mirrors the two-part fix that itinerary.unlock needed
 * (1789500000000-GrantAdminItineraryUnlock +
 * 1789600000000-GrantAdministratorItineraryUnlock), rolled into one
 * migration since the lesson from those is already known:
 *
 *   1. The permission row itself is inserted here directly (guarded by a
 *      NOT EXISTS check) instead of relying on the permission-seeder having
 *      already synced config/permissions.yml first. On a brand-new install
 *      migrations run before the app (and its seeder) ever boots, so a
 *      migration that only *grants* a permission — and assumes the row
 *      already exists — would silently do nothing the first time it runs,
 *      exactly what happened with itinerary.unlock and `admin`.
 *   2. Granted to both the seeded `admin` system role AND to any role
 *      literally named `administrator` — the internal `name` a custom role
 *      gets when someone creates it from Settings → Roles with the display
 *      name "Administrator" (see slugify() in RoleMatrix.tsx). That's a
 *      separate DB row from `admin` and the permission-seeder never touches
 *      non-system roles, so it has to be granted explicitly here too.
 *   3. `super_admin` needs no explicit grant: it holds `permissions: "*"` in
 *      config/permissions.yml and PermissionsGuard/ItineraryService bypass
 *      permission checks for it entirely.
 *
 * Safe to run more than once and safe regardless of run order relative to
 * the seeder — every insert is guarded by a NOT EXISTS check.
 */
export class GrantItineraryDeleteDayPermission1790400000000 implements MigrationInterface {
    name = 'GrantItineraryDeleteDayPermission1790400000000'

    private static readonly PERMISSION = {
        name: 'itinerary.deleteDay',
        displayName: 'Delete Itinerary Day',
        module: 'itinerary',
        action: 'deleteDay',
    };
    private static readonly ROLES = ['admin', 'administrator'];

    public async up(queryRunner: QueryRunner): Promise<void> {
        const { name, displayName, module, action } = GrantItineraryDeleteDayPermission1790400000000.PERMISSION;

        // Ensure the permission row itself exists first — see class comment,
        // point 1. Mirrors PermissionSeederService#seedPermissions.
        await queryRunner.query(
            `
            INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action")
            SELECT $1::character varying, $2, $3, $4
            WHERE NOT EXISTS (
                SELECT 1 FROM "auth_schema"."permissions" WHERE "name" = $1::character varying
            )
            `,
            [name, displayName, module, action],
        );

        for (const role of GrantItineraryDeleteDayPermission1790400000000.ROLES) {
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
                [role, name],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Non-destructive by design: only revoke exactly the grants this
        // migration added (never anything an admin may have additionally
        // assigned by hand in the interim), and leave the permission row
        // itself in place rather than deleting it out from under anyone.
        for (const role of GrantItineraryDeleteDayPermission1790400000000.ROLES) {
            await queryRunner.query(
                `
                DELETE FROM "auth_schema"."role_permissions" rp
                USING "auth_schema"."roles" r, "auth_schema"."permissions" p
                WHERE rp.role_id = r.id
                  AND rp.permission_id = p.id
                  AND r.name = $1
                  AND p.name = 'itinerary.deleteDay'
                `,
                [role],
            );
        }
    }
}