import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1777016136080 implements MigrationInterface {
    name = 'Migration1777016136080'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "vehicle_number" character varying(50)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "vehicle_type_id" character varying(100)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "vehicle_type_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "road_captain_id" character varying(100)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "road_captain_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "vehicle_consultant_id" character varying(100)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "vehicle_consultant_name" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "doc_insurance" character varying(500)`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "doc_insurance"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "vehicle_consultant_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "vehicle_consultant_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "road_captain_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "road_captain_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "vehicle_type_name"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "vehicle_type_id"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "vehicle_number"`);
    }

}
