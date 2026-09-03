import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds a `priority` column to crm_schema.activities so tasks/calls/meetings
 * created from the Lead detail page's Activity Timeline can carry a
 * priority (low/medium/high/urgent), matching ActivityPriority in
 * activity.dto.ts. Defaults to 'medium' so existing rows are unaffected.
 */
export class Migration1788300000000 implements MigrationInterface {
    name = 'Migration1788300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."activities" ADD "priority" character varying NOT NULL DEFAULT 'medium'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."activities" DROP COLUMN "priority"`);
    }

}