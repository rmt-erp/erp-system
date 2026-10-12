import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 5 — vendor invoice verification (Reservation department).
 *
 *  • booking_schema.booking_vendor_invoices: one row per vendor (per section) per booking.
 *    Reservation Officer records the vendor's invoice number / received date / amount; the
 *    Reservation Manager approves it (approver + approval date are filled in automatically).
 *    Once approved, that vendor's service lines on the booking are locked.
 *  • booking_schema.booking_vendor_invoice_changes: a request to change an approved invoice /
 *    unblock its service. Only an Admin can approve or reject it.
 *  • Two permissions: invoices.record and invoices.approve.
 *      invoices.record  → roles whose name contains "reserv"
 *      invoices.approve → roles whose name contains both "reserv" and "manag"
 *    A Reservation role with another name: tick the boxes in Settings → Roles.
 *
 * Purely additive. Safe to run more than once.
 */
export class AddVendorInvoiceVerification1792200000000 implements MigrationInterface {
    name = 'AddVendorInvoiceVerification1792200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_vendor_invoices" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "booking_id" uuid NOT NULL,
                "section" character varying(20) NOT NULL,
                "vendor_key" character varying(200) NOT NULL,
                "vendor_id" uuid,
                "vendor_name" character varying NOT NULL,
                "invoice_number" character varying(100) NOT NULL,
                "received_date" date NOT NULL,
                "amount" numeric(14,2) NOT NULL,
                "currency" character varying(10) NOT NULL DEFAULT 'USD',
                "notes" text,
                "status" character varying(10) NOT NULL DEFAULT 'pending',
                "recorded_by_id" uuid,
                "recorded_by_name" character varying,
                "approved_by_id" uuid,
                "approved_by_name" character varying,
                "approved_at" TIMESTAMP WITH TIME ZONE,
                "history" jsonb NOT NULL DEFAULT '[]',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_booking_vendor_invoices" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_booking_vendor_invoices_vendor" ON "booking_schema"."booking_vendor_invoices" ("booking_id", "section", "vendor_key")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_vendor_invoices_status" ON "booking_schema"."booking_vendor_invoices" ("status")`);

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "booking_schema"."booking_vendor_invoice_changes" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "invoice_id" uuid NOT NULL,
                "booking_id" uuid NOT NULL,
                "kind" character varying(20) NOT NULL,
                "reason" text NOT NULL,
                "proposed" jsonb,
                "status" character varying(10) NOT NULL DEFAULT 'pending',
                "requested_by_id" uuid,
                "requested_by_name" character varying,
                "requested_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "decided_by_id" uuid,
                "decided_by_name" character varying,
                "decided_at" TIMESTAMP WITH TIME ZONE,
                "decision_note" text,
                CONSTRAINT "PK_booking_vendor_invoice_changes" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_vendor_invoice_changes_invoice" ON "booking_schema"."booking_vendor_invoice_changes" ("invoice_id", "status")`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_booking_vendor_invoice_changes_status" ON "booking_schema"."booking_vendor_invoice_changes" ("status")`);

        // Permissions (rows only appear in Settings → Roles once inserted).
        for (const [name, display, action] of [
            ['invoices.record', 'Record Vendor Invoices (Reservation Officer)', 'record'],
            ['invoices.approve', 'Approve Vendor Invoices (Reservation Manager)', 'approve'],
        ]) {
            await queryRunner.query(
                `INSERT INTO "auth_schema"."permissions" ("name", "display_name", "module", "action")
                 SELECT $1::character varying, $2, 'invoices', $3
                 WHERE NOT EXISTS (SELECT 1 FROM "auth_schema"."permissions" WHERE "name" = $1::character varying)`,
                [name, display, action],
            );
        }

        // Default grants — by role name only; nothing is removed from any role.
        await queryRunner.query(`
            INSERT INTO "auth_schema"."role_permissions" ("role_id", "permission_id")
            SELECT r."id", p."id"
            FROM "auth_schema"."roles" r
            CROSS JOIN "auth_schema"."permissions" p
            WHERE p."name" = 'invoices.record' AND LOWER(r."name") LIKE '%reserv%'
              AND NOT EXISTS (SELECT 1 FROM "auth_schema"."role_permissions" rp WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id")
        `);
        await queryRunner.query(`
            INSERT INTO "auth_schema"."role_permissions" ("role_id", "permission_id")
            SELECT r."id", p."id"
            FROM "auth_schema"."roles" r
            CROSS JOIN "auth_schema"."permissions" p
            WHERE p."name" = 'invoices.approve' AND LOWER(r."name") LIKE '%reserv%' AND LOWER(r."name") LIKE '%manag%'
              AND NOT EXISTS (SELECT 1 FROM "auth_schema"."role_permissions" rp WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id")
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DELETE FROM "auth_schema"."role_permissions"
            WHERE "permission_id" IN (SELECT "id" FROM "auth_schema"."permissions" WHERE "name" IN ('invoices.record', 'invoices.approve'))
        `);
        await queryRunner.query(`DELETE FROM "auth_schema"."permissions" WHERE "name" IN ('invoices.record', 'invoices.approve')`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_vendor_invoice_changes_status"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_vendor_invoice_changes_invoice"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_vendor_invoice_changes"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."IDX_booking_vendor_invoices_status"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "booking_schema"."UQ_booking_vendor_invoices_vendor"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "booking_schema"."booking_vendor_invoices"`);
    }
}