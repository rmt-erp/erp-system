import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1784616479898 implements MigrationInterface {
    name = 'Migration1784616479898'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."itinerary_pdf_images" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "itinerary_id" uuid NOT NULL, "day_number" integer, "image_url" text NOT NULL, "caption" text, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_090408b347596b1a421b2baede6" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "cover_title" character varying`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "cover_subtitle" character varying`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "pdf_body_html" text`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" ADD "pdf_generated_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "pdf_generated_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "pdf_body_html"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "cover_subtitle"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itineraries" DROP COLUMN "cover_title"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."itinerary_pdf_images"`);
    }

}
