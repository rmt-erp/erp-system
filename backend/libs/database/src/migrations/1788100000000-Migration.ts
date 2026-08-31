import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1788100000000 implements MigrationInterface {
    name = 'Migration1788100000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── Primary contact fields (Zoho-style lead form) ───────────────────────
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "company_name" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "nationality" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "preferred_language" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "preferred_contact_method" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "address" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "city" character varying`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" ADD "country" character varying`);

        // ── Per-guest details (one row per pax on the lead) ─────────────────────
        await queryRunner.query(`
            CREATE TABLE "crm_schema"."lead_guests" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "lead_id" uuid NOT NULL,
                "full_name" character varying NOT NULL,
                "date_of_birth" date,
                "gender" character varying,
                "relationship" character varying,
                "nationality" character varying,
                "passport_number" character varying,
                "passport_expiry_date" date,
                "passport_scan_url" character varying,
                "visa_status" character varying,
                "dietary_preference" character varying,
                "medical_condition" text,
                "room_sharing_preference" character varying,
                "room_sharing_with" character varying,
                "frequent_flyer_number" character varying,
                "sort_order" integer NOT NULL DEFAULT '0',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_lead_guests_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            ALTER TABLE "crm_schema"."lead_guests"
            ADD CONSTRAINT "FK_lead_guests_lead_id"
            FOREIGN KEY ("lead_id") REFERENCES "crm_schema"."leads"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "crm_schema"."lead_guests" DROP CONSTRAINT "FK_lead_guests_lead_id"`);
        await queryRunner.query(`DROP TABLE "crm_schema"."lead_guests"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "country"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "city"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "address"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "preferred_contact_method"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "preferred_language"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "nationality"`);
        await queryRunner.query(`ALTER TABLE "crm_schema"."leads" DROP COLUMN "company_name"`);
    }

}