import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Registers the "bookings.itinerary_update" permission. Safe to run more than once.
 * It is granted to no role: assign it in Settings -> Roles.
 */
export class AddItineraryTablePermission1795672800000 implements MigrationInterface {
  name = 'AddItineraryTablePermission1795672800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action", "description")
       VALUES ('bookings.itinerary_update', 'Update Itinerary Table', 'bookings', 'itinerary_update',
               'Edit only the Itinerary table cells owned by the user''s own department, without bookings.edit')
       ON CONFLICT ("name") DO NOTHING`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "auth_schema"."role_permissions" WHERE "permission_id" IN
         (SELECT "id" FROM "auth_schema"."permissions" WHERE "name" = 'bookings.itinerary_update')`,
    );
    await queryRunner.query(`DELETE FROM "auth_schema"."permissions" WHERE "name" = 'bookings.itinerary_update'`);
  }
}