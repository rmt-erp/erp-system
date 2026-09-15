import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1788800000000 implements MigrationInterface {
    name = 'Migration1788800000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" ADD "is_trekking_lodge" boolean NOT NULL DEFAULT false`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendors" DROP COLUMN "is_trekking_lodge"`);
    }

}