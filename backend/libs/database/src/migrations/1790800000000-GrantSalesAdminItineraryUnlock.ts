import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Grants the Sales Admin role the itinerary Verify & Lock / Unlock
 * permission (`itinerary.unlock`).
 *
 * Sales Admin is a custom role (created from Settings → Roles, so its
 * internal `name` is the slug of its display name: `sales_admin`). The API
 * and the frontend already treat that role as an implicit holder of
 * `itinerary.unlock` (see SALES_ADMIN_IMPLIED_PERMISSIONS in
 * libs/auth/src/utils/role-access.ts), so Verify & Lock works regardless of
 * this migration. This migration only makes the stored grant agree with
 * that, so Settings → Roles shows the box ticked for Sales Admin.
 *
 * Does NOT create the role — if no role named `sales_admin` exists yet this
 * is a no-op. Safe to run more than once (NOT EXISTS guard).
 */
export class GrantSalesAdminItineraryUnlock1790800000000 implements MigrationInterface {
    name = 'GrantSalesAdminItineraryUnlock1790800000000'

    private static readonly ROLES = ['sales_admin'];
    private static readonly PERMISSIONS = ['itinerary.unlock'];

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const role of GrantSalesAdminItineraryUnlock1790800000000.ROLES) {
            for (const permission of GrantSalesAdminItineraryUnlock1790800000000.PERMISSIONS) {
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
        for (const role of GrantSalesAdminItineraryUnlock1790800000000.ROLES) {
            for (const permission of GrantSalesAdminItineraryUnlock1790800000000.PERMISSIONS) {
                await queryRunner.query(
                    `
                    DELETE FROM "auth_schema"."role_permissions" rp
                    USING "auth_schema"."roles" r, "auth_schema"."permissions" p
                    WHERE rp.role_id = r.id
                      AND rp.permission_id = p.id
                      AND r.name = $1
                      AND p.name = $2
                    `,
                    [role, permission],
                );
            }
        }
    }
}