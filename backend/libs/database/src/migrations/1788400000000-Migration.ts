import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Itinerary lock/unlock feature.
 *
 * Adds the columns needed to mark an itinerary's "final version" as locked
 * (read-only for anyone without unlock rights) and to keep a light audit
 * trail of who locked/unlocked it and when. See ItineraryService#lock /
 * #unlock and the `itinerary.unlock` permission (admin, super_admin, and
 * *_manager roles — see config/permissions.yml).
 */
export class Migration1788400000000 implements MigrationInterface {
    name = 'Migration1788400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "is_locked" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "locked_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "locked_by" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "locked_by_name" character varying`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "unlocked_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "unlocked_by" uuid`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "unlocked_by_name" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "unlocked_by_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "unlocked_by"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "unlocked_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "locked_by_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "locked_by"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "locked_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "is_locked"`);
    }
}