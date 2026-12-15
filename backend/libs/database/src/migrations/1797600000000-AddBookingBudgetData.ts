import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds booking_schema.bookings.budget_data — the Preliminary and Final budgets built on the booking page
 * ("Generate budget"), stored on the booking so they follow the user across browsers and devices.
 *
 * One nullable jsonb column: { preliminary?: {...}, final?: {...} } (shape is owned by the frontend,
 * see frontend lib/booking-budget.ts → SavedBudget). Purely additive — no existing column is touched and
 * every existing booking simply has NULL.
 */
export class AddBookingBudgetData1797600000000 implements MigrationInterface {
    name = 'AddBookingBudgetData1797600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" ADD COLUMN IF NOT EXISTS "budget_data" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "booking_schema"."bookings" DROP COLUMN IF EXISTS "budget_data"`);
    }
}