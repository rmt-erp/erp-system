import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Seeds a default "Agent" lead source (is_agent_source = true) so the
 * lead-creation form has something to default-select on a fresh install —
 * without this row, `sources.find(s => s.isAgentSource)` on the frontend
 * has nothing to find and the "Agent" option never appears at all.
 *
 * Idempotent: skips the insert if an agent-flagged source already exists
 * (e.g. this ran before, or someone created one by hand via "Manage
 * sources" before upgrading).
 */
export class Migration1788200000000 implements MigrationInterface {
    name = 'Migration1788200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const existing = await queryRunner.query(
            `SELECT id FROM "crm_schema"."lead_sources" WHERE "is_agent_source" = true LIMIT 1`,
        );
        if (existing.length === 0) {
            await queryRunner.query(`
                INSERT INTO "crm_schema"."lead_sources" ("name", "is_agent_source", "sort_order", "is_active")
                VALUES ('Agent', true, 0, true)
            `);
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "crm_schema"."lead_sources" WHERE "name" = 'Agent' AND "is_agent_source" = true`,
        );
    }
}