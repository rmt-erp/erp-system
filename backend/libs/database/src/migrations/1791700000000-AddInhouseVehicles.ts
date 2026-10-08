import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Inventory Setup → People → In-house Vehicles.
 *
 *   • creates inventory_schema.inhouse_vehicles
 *       (vehicle number, optional name, assigned road captain, optional
 *        condition: working | in_repair | damaged, optional resource files)
 *   • inserts the two permission rows (view / manage) so they show up in
 *     Settings → Roles on any install
 *   • grants them to every role that already holds the matching Road Captains
 *     permission, so people who could manage road captains can manage these
 *     too (nobody else gains access)
 *
 * Safe to run more than once — every statement is guarded.
 */
export class AddInhouseVehicles1791700000000 implements MigrationInterface {
    name = 'AddInhouseVehicles1791700000000'

    private static readonly PERMS: Array<{ name: string; display: string; action: string; copyFrom: string }> = [
        {
            name: 'inventory.lookups.inhouseVehicles.view',
            display: 'View In-house Vehicles',
            action: 'lookups.inhouseVehicles.view',
            copyFrom: 'inventory.lookups.roadCaptains.view',
        },
        {
            name: 'inventory.lookups.inhouseVehicles.manage',
            display: 'Manage In-house Vehicles',
            action: 'lookups.inhouseVehicles.manage',
            copyFrom: 'inventory.lookups.roadCaptains.manage',
        },
    ]

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "inventory_schema"."inhouse_vehicles" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "vehicle_number" character varying(50) NOT NULL,
                "vehicle_name" character varying(255),
                "road_captain_id" uuid,
                "condition" character varying(20),
                "resource_urls" text array NOT NULL DEFAULT '{}',
                "sort_order" integer NOT NULL DEFAULT '0',
                "is_active" boolean NOT NULL DEFAULT true,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP,
                CONSTRAINT "PK_inhouse_vehicles_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "UQ_inhouse_vehicles_number"
            ON "inventory_schema"."inhouse_vehicles" (lower(regexp_replace("vehicle_number", '[\\s-]+', '', 'g')))
            WHERE "deleted_at" IS NULL
        `);

        for (const p of AddInhouseVehicles1791700000000.PERMS) {
            await queryRunner.query(
                `
                INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action")
                SELECT $1::character varying, $2, 'inventory', $3
                WHERE NOT EXISTS (
                    SELECT 1 FROM "auth_schema"."permissions" WHERE "name" = $1::character varying
                )
                `,
                [p.name, p.display, p.action],
            );
            await queryRunner.query(
                `
                INSERT INTO "auth_schema"."role_permissions" ("role_id", "permission_id")
                SELECT rp."role_id", np."id"
                FROM "auth_schema"."role_permissions" rp
                JOIN "auth_schema"."permissions" op ON op."id" = rp."permission_id" AND op."name" = $2
                JOIN "auth_schema"."permissions" np ON np."name" = $1
                WHERE NOT EXISTS (
                    SELECT 1 FROM "auth_schema"."role_permissions" x
                    WHERE x."role_id" = rp."role_id" AND x."permission_id" = np."id"
                )
                `,
                [p.name, p.copyFrom],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const p of AddInhouseVehicles1791700000000.PERMS) {
            await queryRunner.query(
                `DELETE FROM "auth_schema"."role_permissions"
                 WHERE "permission_id" IN (SELECT "id" FROM "auth_schema"."permissions" WHERE "name" = $1)`,
                [p.name],
            );
            await queryRunner.query(`DELETE FROM "auth_schema"."permissions" WHERE "name" = $1`, [p.name]);
        }
        await queryRunner.query(`DROP INDEX IF EXISTS "inventory_schema"."UQ_inhouse_vehicles_number"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "inventory_schema"."inhouse_vehicles"`);
    }
}