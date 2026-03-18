import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773661277024 implements MigrationInterface {
    name = 'Migration1773661277024'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "setting_schema"."audit_log_action_type_enum" AS ENUM('CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'EXPORT', 'APPROVE', 'REJECT')`);
        await queryRunner.query(`CREATE TABLE "setting_schema"."audit_log" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "user_name" character varying, "action_type" "setting_schema"."audit_log_action_type_enum" NOT NULL, "entity_type" character varying NOT NULL, "entity_id" character varying, "before_state" jsonb, "after_state" jsonb, "metadata" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_07fefa57f7f5ab8fc3f52b3ed0b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_2ad7930a7c2af80585c8c1b770" ON "setting_schema"."audit_log" ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_58ed265de38e74f103f7dde6c1" ON "setting_schema"."audit_log" ("action_type") `);
        await queryRunner.query(`CREATE INDEX "IDX_43fef0ec7f613c19c612fffe62" ON "setting_schema"."audit_log" ("entity_type", "entity_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_cb11bd5b662431ea0ac455a27d" ON "setting_schema"."audit_log" ("user_id") `);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP INDEX "setting_schema"."IDX_cb11bd5b662431ea0ac455a27d"`);
        await queryRunner.query(`DROP INDEX "setting_schema"."IDX_43fef0ec7f613c19c612fffe62"`);
        await queryRunner.query(`DROP INDEX "setting_schema"."IDX_58ed265de38e74f103f7dde6c1"`);
        await queryRunner.query(`DROP INDEX "setting_schema"."IDX_2ad7930a7c2af80585c8c1b770"`);
        await queryRunner.query(`DROP TABLE "setting_schema"."audit_log"`);
        await queryRunner.query(`DROP TYPE "setting_schema"."audit_log_action_type_enum"`);
    }

}
