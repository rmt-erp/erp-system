import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1782733258033 implements MigrationInterface {
    name = 'Migration1782733258033'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "has_tour_leader" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "tour_leader_count" integer DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "tour_leader_rooms" jsonb DEFAULT '[]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "tour_leader_rooms"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "tour_leader_count"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "has_tour_leader"`);
    }

}
