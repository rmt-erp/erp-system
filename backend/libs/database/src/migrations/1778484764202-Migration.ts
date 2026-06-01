import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1778484764202 implements MigrationInterface {
    name = 'Migration1778484764202'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."service_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "service_id" uuid NOT NULL, "snapshot" jsonb NOT NULL, "changed_by" character varying(255), "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_87a290fb43cabe61c55e0481dce" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_1f218da98341771bd16e5687d4" ON "auth_schema"."service_history" ("service_id", "created_at") `);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."service_history" ADD CONSTRAINT "FK_03c46da7e0bf68a84ca4f336aab" FOREIGN KEY ("service_id") REFERENCES "auth_schema"."services"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."service_history" DROP CONSTRAINT "FK_03c46da7e0bf68a84ca4f336aab"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_1f218da98341771bd16e5687d4"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."service_history"`);
    }

}
