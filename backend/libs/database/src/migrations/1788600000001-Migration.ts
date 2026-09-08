import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Itinerary verify & lock approval workflow.
 *
 * Sales / the Travel Consultant prepares the itinerary and its costing;
 * a Super Admin, Admin or Sales Manager (Travel Consultant Manager) then
 * reviews it and "verifies & locks" it as the final version (see
 * ItineraryController#lock / ItineraryService#lockItinerary, which now
 * require the `itinerary.unlock` permission instead of `itinerary.edit`).
 *
 * The permission-seeder (see libs/auth/src/services/permission-seeder.service.ts)
 * only assigns default permissions to a role the FIRST time that role is
 * created — for any role that already exists in the database, permissions
 * are left untouched ("permissions preserved"). That means updating
 * config/permissions.yml alone would not grant the new permissions to a
 * `sales_agent` / `sales_manager` role that was seeded before this change.
 * This migration grants them directly, idempotently, so existing
 * installs pick up the new workflow without needing to re-seed or hand-edit
 * roles in Settings → Roles:
 *
 *   - sales_agent   (Sales / Travel Consultant): + itinerary.create, itinerary.edit
 *                    (NOT itinerary.unlock — they can never verify/lock or
 *                    unlock their own itinerary)
 *   - sales_manager (Sales Manager / Travel Consultant Manager): + itinerary.edit,
 *                    itinerary.unlock (can verify & lock, and unlock for
 *                    corrections, i.e. acts as the "HOD" for this workflow)
 *
 * Safe to run more than once and safe if either role or permission is
 * absent (e.g. a fresh install whose seeder already applied the updated
 * YAML) — every insert is guarded by a NOT EXISTS check.
 */
export class Migration1788600000001 implements MigrationInterface {
    name = 'Migration1788600000001'

    private static readonly GRANTS: Array<{ role: string; permissions: string[] }> = [
        { role: 'sales_agent', permissions: ['itinerary.create', 'itinerary.edit'] },
        { role: 'sales_manager', permissions: ['itinerary.edit', 'itinerary.unlock'] },
    ];

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const grant of Migration1788600000001.GRANTS) {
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
        // Non-destructive by design: we only ever revoke exactly the grants
        // this migration added, never any permission an admin may have
        // additionally assigned by hand in the interim.
        for (const grant of Migration1788600000001.GRANTS) {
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