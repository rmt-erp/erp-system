import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Hotel vendors: rate validities.
 *
 *  - auth_schema.vendors.rate_validity_from / rate_validity_to: date range of the vendor's existing
 *    ("base") rates — the ones already stored in room_type_rates, meal_extra_services, additional_products, etc.
 *  - auth_schema.vendors.rate_validities: any additional validity periods, each a full copy of
 *    check-in/out, accommodation type, room rates, meals/services and packages (JSONB array).
 *
 * Purely additive — nothing existing is altered or dropped, and existing rows keep working untouched.
 */
export class AddVendorRateValidities1797300000000 implements MigrationInterface {
    name = 'AddVendorRateValidities1797300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD COLUMN IF NOT EXISTS "rate_validity_from" date`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD COLUMN IF NOT EXISTS "rate_validity_to" date`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD COLUMN IF NOT EXISTS "rate_validities" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN IF EXISTS "rate_validities"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN IF EXISTS "rate_validity_to"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN IF EXISTS "rate_validity_from"`);
    }
}