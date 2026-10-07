import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Introduces `dashboard.view` — controls whether a user sees the main
 * "Dashboard" navbar item / the /dashboard page. Users without it are sent to
 * /department-dashboard after login instead.
 *
 * So that nothing changes for anyone on rollout (everybody could see the main
 * dashboard before), the permission is inserted AND granted to every existing
 * role. Afterwards, untick "View Main Dashboard" per role in Settings → Roles
 * for the roles that should not have it.
 *
 * Safe to run more than once: every insert is guarded by NOT EXISTS, and it
 * does not depend on the permission seeder having run first.
 */
export class AddDashboardViewPermission1791200000000 implements MigrationInterface {
    name = 'AddDashboardViewPermission1791200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `
            INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action")
            SELECT 'dashboard.view'::character varying, 'View Main Dashboard', 'dashboard', 'view'
            WHERE NOT EXISTS (
                SELECT 1 FROM "auth_schema"."permissions" WHERE "name" = 'dashboard.view'::character varying
            )
            `,
        );

        await queryRunner.query(
            `
            INSERT INTO "auth_schema"."role_permissions" ("role_id", "permission_id")
            SELECT r.id, p.id
            FROM "auth_schema"."roles" r, "auth_schema"."permissions" p
            WHERE p.name = 'dashboard.view'
              AND NOT EXISTS (
                SELECT 1 FROM "auth_schema"."role_permissions" rp
                WHERE rp.role_id = r.id AND rp.permission_id = p.id
              )
            `,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `
            DELETE FROM "auth_schema"."role_permissions"
            WHERE "permission_id" IN (
                SELECT "id" FROM "auth_schema"."permissions" WHERE "name" = 'dashboard.view'
            )
            `,
        );
        await queryRunner.query(
            `DELETE FROM "auth_schema"."permissions" WHERE "name" = 'dashboard.view'`,
        );
    }
}