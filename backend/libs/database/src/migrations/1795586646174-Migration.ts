import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1795586646174 implements MigrationInterface {
    name = 'Migration1795586646174'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "auth_schema"."itinerary_margin_requests" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "itinerary_id" uuid NOT NULL,
                "itinerary_title" character varying(300),
                "day_number" integer NOT NULL,
                "item_key" character varying(300) NOT NULL,
                "vendor_id" character varying(100),
                "vendor_name" character varying(300),
                "current_margin_pct" numeric(8,2) NOT NULL,
                "requested_margin_pct" numeric(8,2) NOT NULL,
                "note" text,
                "status" character varying(20) NOT NULL DEFAULT 'pending',
                "requested_by" uuid,
                "requested_by_name" character varying(200),
                "decided_by" uuid,
                "decided_by_name" character varying(200),
                "decided_at" TIMESTAMP WITH TIME ZONE,
                "applied_margin_pct" numeric(8,2),
                "decision_note" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_9f778a34b86d1a7c61e3b954812" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_84b2412352bab02b62886795fa" ON "auth_schema"."itinerary_margin_requests" ("itinerary_id")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_e5a2f5a51c12ffa36600f5f244" ON "auth_schema"."itinerary_margin_requests" ("status")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_itin_margin_req_item" ON "auth_schema"."itinerary_margin_requests" ("itinerary_id", "day_number", "item_key", "status")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_itin_margin_req_item"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_e5a2f5a51c12ffa36600f5f244"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_84b2412352bab02b62886795fa"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "auth_schema"."itinerary_margin_requests"`);
    }
}