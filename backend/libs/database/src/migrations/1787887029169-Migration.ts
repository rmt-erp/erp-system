import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1787887029169 implements MigrationInterface {
    name = 'Migration1787887029169'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_notifications_user_id"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_notifications_is_read"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."activities" ADD "agent_id" uuid`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`CREATE INDEX "IDX_9a8a82462cab47c73d25f49261" ON "auth_schema"."notifications" ("user_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_f12148ce379462ebbb4d06cc13" ON "auth_schema"."notifications" ("is_read") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_f12148ce379462ebbb4d06cc13"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_9a8a82462cab47c73d25f49261"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."activities" DROP COLUMN "agent_id"`);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_is_read" ON "auth_schema"."notifications" ("is_read") `);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_user_id" ON "auth_schema"."notifications" ("user_id") `);
    }

}
