import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Grants itinerary Verify & Lock / Unlock power to the `admin` role and to
 * any role literally named `administrator` — the exact role `name` a
 * custom role ends up with when someone creates it from Settings → Roles
 * with the display name "Administrator" (the create-role form slugifies
 * the display name into the role's internal `name` — see slugify() in
 * RoleMatrix.tsx). That's a completely separate database row from the
 * seeded `admin` system role, so granting `admin` this power (as the
 * earlier 1789500000000-GrantAdminItineraryUnlock migration did) never
 * reached it.
 *
 * This migration:
 *   1. Re-confirms `admin` holds itinerary.unlock / itinerary.import /
 *      itinerary.merge (idempotent — a no-op if 1789500000000 already
 *      applied, included here so this migration is self-contained).
 *   2. Grants the exact same three permissions to a role named
 *      `administrator`, if one exists. It does NOT create that role —
 *      only Settings → Roles (or a super admin) should decide whether
 *      that role exists at all. If no such role exists yet, this step is
 *      simply a no-op.
 *
 * ItineraryService#canUnlockItinerary and #canBypassOwnership also treat
 * the `admin` and `administrator` role *names* as always allowed,
 * independent of this migration — see itinerary.service.ts. This
 * migration is what makes the actual DB-backed grant agree with that, so
 * the frontend's usePermission('itinerary.unlock') check (which drives
 * whether the Lock/Unlock buttons even render) also lights up correctly,
 * not just the backend bypass.
 *
 * Safe to run more than once and safe if the role/permission rows are
 * absent: every insert is guarded by a NOT EXISTS check.
 */
export class GrantAdministratorItineraryUnlock1789600000000 implements MigrationInterface {
    name = 'GrantAdministratorItineraryUnlock1789600000000'

    private static readonly PERMISSIONS = ['itinerary.unlock', 'itinerary.import', 'itinerary.merge'];
    private static readonly ROLES = ['admin', 'administrator'];

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const role of GrantAdministratorItineraryUnlock1789600000000.ROLES) {
            for (const permission of GrantAdministratorItineraryUnlock1789600000000.PERMISSIONS) {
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
                    [role, permission],
                );
            }
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Non-destructive by design: only revoke exactly the grants this
        // migration added, never any permission an admin may have
        // additionally assigned by hand in the interim. `admin`'s grants
        // are left untouched here on purpose — reverting this migration
        // shouldn't re-break the original 1789500000000 fix.
        for (const permission of GrantAdministratorItineraryUnlock1789600000000.PERMISSIONS) {
            await queryRunner.query(
                `
                DELETE FROM "auth_schema"."role_permissions" rp
                USING "auth_schema"."roles" r, "auth_schema"."permissions" p
                WHERE rp.role_id = r.id
                  AND rp.permission_id = p.id
                  AND r.name = 'administrator'
                  AND p.name = $1
                `,
                [permission],
            );
        }
    }
}