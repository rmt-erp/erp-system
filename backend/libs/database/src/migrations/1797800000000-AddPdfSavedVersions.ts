import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds pdf_saved_versions (jsonb) to auth_schema.itineraries and booking_schema.bookings — the last saved body of each
 * itinerary type (Descriptive / Client / Office), shown in the Edit PDF page's "Generated Itinerary" dropdown.
 * Purely additive: existing rows simply have NULL.
 */
export class AddPdfSavedVersions1797800000000 implements MigrationInterface {
    name = 'AddPdfSavedVersions1797800000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD COLUMN IF NOT EXISTS "pdf_saved_versions" jsonb`);
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "pdf_saved_versions" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "pdf_saved_versions"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN IF EXISTS "pdf_saved_versions"`);
    }
}