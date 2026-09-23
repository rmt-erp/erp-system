import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1790162736969 implements MigrationInterface {
    name = 'Migration1790162736969'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "created_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "updated_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "updated_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "updated_at" TIMESTAMP NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "created_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "created_at" TIMESTAMP NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
    }

}
