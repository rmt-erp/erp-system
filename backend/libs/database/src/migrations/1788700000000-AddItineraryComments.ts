import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds itinerary_comments — the comment/issue thread backing:
 *   - the comment icon on each day's accordion header (Itinerary Plan page)
 *   - the comment icon on each costing row (Itinerary Pricing page)
 *
 * See ItineraryComment entity for full field documentation. One thread per
 * (itinerary_id, target_type, day_number, item_type, item_key) — enforced
 * by a unique index. `status` (open/resolved) drives both the red/green
 * indicator on the icon and the "can't verify & lock while issues are
 * unresolved" gate in ItineraryService#lockItinerary.
 */
export class AddItineraryComments1788700000000 implements MigrationInterface {
  name = 'AddItineraryComments1788700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_schema"."itinerary_comments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "itinerary_id" uuid NOT NULL,
        "target_type" character varying(20) NOT NULL,
        "day_number" integer NOT NULL DEFAULT 0,
        "item_type" character varying(30) NOT NULL DEFAULT '',
        "item_key" character varying(300) NOT NULL DEFAULT '',
        "item_label" character varying(300),
        "status" character varying(20) NOT NULL DEFAULT 'open',
        "messages" jsonb NOT NULL DEFAULT '[]',
        "created_by" uuid,
        "created_by_name" character varying,
        "resolved_by" uuid,
        "resolved_by_name" character varying,
        "resolved_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_itinerary_comments" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_itin_comments_thread"
      ON "auth_schema"."itinerary_comments"
      ("itinerary_id", "target_type", "day_number", "item_type", "item_key")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_itinerary_comments_itinerary_id"
      ON "auth_schema"."itinerary_comments" ("itinerary_id")
    `);

    // Speeds up ItineraryService#lockItinerary's "any open issues?" check.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_itinerary_comments_status"
      ON "auth_schema"."itinerary_comments" ("itinerary_id", "status")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_schema"."itinerary_comments"`);
  }
}