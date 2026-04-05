import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1775372253040 implements MigrationInterface {
    name = 'Migration1775372253040'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "auth_schema"."vendor_change_logs_change_type_enum" AS ENUM('CREATE', 'UPDATE', 'DELETE')`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."vendor_change_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vendor_id" uuid NOT NULL, "changed_by" uuid, "change_type" "auth_schema"."vendor_change_logs_change_type_enum" NOT NULL, "changes" jsonb NOT NULL DEFAULT '[]', "previous_data" jsonb, "new_data" jsonb, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_3c5d3f682cf1d330821de84b4b4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_2acd89cc5ef462ba6309436793" ON "auth_schema"."vendor_change_logs" ("vendor_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_666461a5eca08410c8f9cedc68" ON "auth_schema"."vendor_change_logs" ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_da48170d10f9e1f5015e61e251" ON "auth_schema"."vendor_change_logs" ("vendor_id", "created_at") `);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_change_logs" ADD CONSTRAINT "FK_2acd89cc5ef462ba63094367932" FOREIGN KEY ("vendor_id") REFERENCES "auth_schema"."vendors"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_change_logs" ADD CONSTRAINT "FK_0cef996fff4f2b07fc73ec7cd38" FOREIGN KEY ("changed_by") REFERENCES "auth_schema"."users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_change_logs" DROP CONSTRAINT "FK_0cef996fff4f2b07fc73ec7cd38"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."vendor_change_logs" DROP CONSTRAINT "FK_2acd89cc5ef462ba63094367932"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_da48170d10f9e1f5015e61e251"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_666461a5eca08410c8f9cedc68"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_2acd89cc5ef462ba6309436793"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."vendor_change_logs"`);
        await queryRunner.query(`DROP TYPE "auth_schema"."vendor_change_logs_change_type_enum"`);
    }

}
