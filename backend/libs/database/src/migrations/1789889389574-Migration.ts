import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1789889389574 implements MigrationInterface {
    name = 'Migration1789889389574'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP CONSTRAINT "FK_lead_guests_lead_id"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_itineraries_lock_requested_at"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_itinerary_comments_itinerary_id"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_itinerary_comments_status"`);
        await queryRunner.query(`CREATE TABLE "booking_schema"."booking_comments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "booking_id" uuid NOT NULL, "message" text NOT NULL, "author_id" uuid, "author_name" character varying, "author_email" character varying, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_cd1f87f2f07f32b7c3ff72c2d99" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0,1,2,3,4,5]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "created_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "created_at" TIMESTAMP NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "updated_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "updated_at" TIMESTAMP NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "gender"`);
        await queryRunner.query(`CREATE TYPE "crm_schema"."lead_guests_gender_enum" AS ENUM('male', 'female', 'other', 'prefer_not_to_say')`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "gender" "crm_schema"."lead_guests_gender_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "relationship"`);
        await queryRunner.query(`CREATE TYPE "crm_schema"."lead_guests_relationship_enum" AS ENUM('self', 'spouse', 'child', 'colleague', 'friend', 'other')`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "relationship" "crm_schema"."lead_guests_relationship_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "visa_status"`);
        await queryRunner.query(`CREATE TYPE "crm_schema"."lead_guests_visa_status_enum" AS ENUM('required', 'not_required', 'in_process', 'approved')`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "visa_status" "crm_schema"."lead_guests_visa_status_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "room_sharing_preference"`);
        await queryRunner.query(`CREATE TYPE "crm_schema"."lead_guests_room_sharing_preference_enum" AS ENUM('single', 'double', 'twin', 'triple')`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "room_sharing_preference" "crm_schema"."lead_guests_room_sharing_preference_enum"`);
        await queryRunner.query(`CREATE INDEX "IDX_c1537c9fc8152831c6cac1fbb5" ON "auth_schema"."itinerary_comments" ("itinerary_id") `);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD CONSTRAINT "FK_d4a41c57ce3381da244193ce54d" FOREIGN KEY ("lead_id") REFERENCES "crm_schema"."leads"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP CONSTRAINT "FK_d4a41c57ce3381da244193ce54d"`);
        await queryRunner.query(`DROP INDEX "auth_schema"."IDX_c1537c9fc8152831c6cac1fbb5"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "room_sharing_preference"`);
        await queryRunner.query(`DROP TYPE "crm_schema"."lead_guests_room_sharing_preference_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "room_sharing_preference" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "visa_status"`);
        await queryRunner.query(`DROP TYPE "crm_schema"."lead_guests_visa_status_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "visa_status" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "relationship"`);
        await queryRunner.query(`DROP TYPE "crm_schema"."lead_guests_relationship_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "relationship" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP COLUMN "gender"`);
        await queryRunner.query(`DROP TYPE "crm_schema"."lead_guests_gender_enum"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD "gender" character varying`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "updated_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" DROP COLUMN "created_at"`);
        await queryRunner.query(`ALTER TABLE "auth_schema"."itinerary_comments" ADD "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`ALTER TABLE "setting_schema"."fiscal_setting" ALTER COLUMN "working_days" SET DEFAULT '[0, 1, 2, 3, 4, 5]'`);
        await queryRunner.query(`DROP TABLE "booking_schema"."booking_comments"`);
        await queryRunner.query(`CREATE INDEX "IDX_itinerary_comments_status" ON "auth_schema"."itinerary_comments" ("itinerary_id", "status") `);
        await queryRunner.query(`CREATE INDEX "IDX_itinerary_comments_itinerary_id" ON "auth_schema"."itinerary_comments" ("itinerary_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_itineraries_lock_requested_at" ON "auth_schema"."itineraries" ("lock_requested_at") `);
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" ADD CONSTRAINT "FK_lead_guests_lead_id" FOREIGN KEY ("lead_id") REFERENCES "crm_schema"."leads"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

}
