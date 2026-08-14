import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1786691333175 implements MigrationInterface {
    name = 'Migration1786691333175'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."departments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "code" character varying(30) NOT NULL, "description" text, "color" character varying(20), "is_default" boolean NOT NULL DEFAULT false, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_839517a681a86bb84cbcc6a1e9d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_8681da666ad9699d568b3e9106" ON "auth_schema"."departments" ("name") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_91fddbe23e927e1e525c152baa" ON "auth_schema"."departments" ("code") `);
        await queryRunner.query(`ALTER TABLE "auth_schema"."users" ADD "department_id" uuid`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."users" ADD CONSTRAINT "FK_0921d1972cf861d568f5271cd85" FOREIGN KEY ("department_id") REFERENCES "auth_schema"."departments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."users" DROP CONSTRAINT "FK_0921d1972cf861d568f5271cd85"`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."users" DROP COLUMN "department_id"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_91fddbe23e927e1e525c152baa"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_8681da666ad9699d568b3e9106"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."departments"`);
    }

}
