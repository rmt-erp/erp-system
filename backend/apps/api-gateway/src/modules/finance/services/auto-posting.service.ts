import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { JournalEntry } from '../entities/journal-entry.entity';
import { AccountsService } from './accounts.service';
import { JournalService } from './journal.service';
import { toYmd, todayYmd } from './finance-context.service';
import type { FinanceActor } from '../finance.types';
import { REVENUE_RECOGNITION, type SystemAccountKey } from '../constants/finance.constants';

/** sourceType values written by auto-posting — one per originating record kind. */
export const SOURCE_BOOKING_PAYMENT = 'booking_payment';
export const SOURCE_VENDOR_INVOICE = 'vendor_invoice';
export const SOURCE_BOOKING_REVENUE = 'booking_revenue';

/** Vendor-invoice section → direct-cost system account. */
const SECTION_COST_ACCOUNT: Record<string, SystemAccountKey> = {
  stay: 'COST_HOTEL',
  transport: 'COST_TRANSPORT',
  flight: 'COST_AIRLINE',
  suppliers: 'COST_OTHER',
};

export type PostingOutcome =
  | { status: 'posted'; entryId: string; entryNumber: string }
  | { status: 'already_posted'; entryId: string; entryNumber: string }
  | { status: 'reposted'; entryId: string; entryNumber: string }
  | { status: 'reversed'; entryId: string; entryNumber: string }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; reason: string };

interface PaymentRow {
  id: string;
  payment_number: string;
  booking_id: string;
  amount: string;
  currency: string;
  payment_method: string;
  payment_date: string | Date;
  status: string;
  reference_number: string | null;
  booking_number: string | null;
  customer_id: string | null;
  customer_name: string | null;
}

/**
 * Turns business events into journal entries through JournalService.createEntry,
 * so they get the same validation (balanced, open period, postable accounts)
 * as anything an accountant types in.
 *
 * Booking payment   →  Dr Cash / Bank        Cr Customer Advances
 * (revenue is NOT recognised on receipt of money — that is a later phase)
 * Booking revenue   →  Dr Customer Advances (held)  Dr Accounts Receivable (rest)   Cr Tour Revenue
 *                       (once the booking is sold and the trip is over — see REVENUE_RECOGNITION)
 * Approved vendor invoice → Dr Direct cost (by section)   Cr Accounts Payable
 *   • approved            → posted
 *   • amount / currency / number corrected while approved → old entry reversed, new one posted
 *   • sent back to pending → entry reversed
 *
 * Posting never blocks the business action: a failure (closed period, missing
 * exchange rate, no fiscal year yet …) is logged and returned as `failed`, and
 * the payment can be posted later with {@link backfillBookingPayments}.
 */
@Injectable()
export class AutoPostingService {
  private readonly logger = new Logger(AutoPostingService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly journal: JournalService,
    private readonly accounts: AccountsService,
  ) {}

  /** Post one booking payment. Safe to call repeatedly — it is idempotent. */
  async postBookingPayment(
    paymentId: string,
    actor: FinanceActor | null,
    manager?: EntityManager,
  ): Promise<PostingOutcome> {
    try {
      const em = manager ?? this.dataSource.manager;
      const rows: PaymentRow[] = await em.query(
        `SELECT p.id, p.payment_number, p.booking_id, p.amount, p.currency, p.payment_method,
                p.payment_date, p.status, p.reference_number,
                b.booking_number, b.customer_id, b.customer_name
           FROM "booking_schema"."booking_payments" p
           LEFT JOIN "booking_schema"."bookings" b ON b.id = p.booking_id
          WHERE p.id = $1`,
        [paymentId],
      );
      const p = rows[0];
      if (!p) return { status: 'skipped', reason: 'Payment not found' };
      if (p.status !== 'completed') return { status: 'skipped', reason: `Payment status is "${p.status}"` };

      const amount = Number(p.amount);
      if (!(amount > 0)) return { status: 'skipped', reason: 'Payment amount is not positive' };

      const existing = await this.findLive(em, SOURCE_BOOKING_PAYMENT, p.id);
      if (existing) return { status: 'already_posted', entryId: existing.id, entryNumber: existing.entryNumber };

      const isCash = (p.payment_method ?? '').trim().toLowerCase() === 'cash';
      // Once the booking's revenue is booked the customer owes us (receivable) — a late payment settles
      // that instead of piling up as an advance.
      const settled = await em.query(
        `SELECT 1 FROM "finance_schema"."journal_entries"
          WHERE source_type = $1 AND source_id = $2 AND status <> 'reversed' AND reversal_of_id IS NULL LIMIT 1`,
        [SOURCE_BOOKING_REVENUE, p.booking_id],
      );
      const afterRevenue = settled.length > 0;
      const [debitAcc, creditAcc] = await Promise.all([
        this.accounts.findBySystemKey(isCash ? 'CASH_IN_HAND' : 'BANK_DEFAULT'),
        this.accounts.findBySystemKey(afterRevenue ? 'ACCOUNTS_RECEIVABLE' : 'CUSTOMER_ADVANCES'),
      ]);
      const label = p.booking_number ? `booking ${p.booking_number}` : 'booking';
      const party = p.customer_name ?? null;
      const entry = await this.journal.createEntry(
        {
          entryDate: toYmd(p.payment_date) || todayYmd(),
          description: `Payment ${p.payment_number} received for ${label}${party ? ` — ${party}` : ''}`,
          reference: p.reference_number || p.payment_number,
          currency: p.currency,
          bookingId: p.booking_id,
          source: 'transaction',
          sourceType: SOURCE_BOOKING_PAYMENT,
          sourceId: p.id,
          lines: [
            {
              accountId: debitAcc.id,
              description: `${p.payment_method} receipt`,
              debit: amount,
              bookingId: p.booking_id,
              customerId: p.customer_id,
              partyName: party,
            },
            {
              accountId: creditAcc.id,
              description: `${afterRevenue ? 'Receivable settled' : 'Advance received'}${p.booking_number ? ` — ${p.booking_number}` : ''}`,
              credit: amount,
              bookingId: p.booking_id,
              customerId: p.customer_id,
              partyName: party,
            },
          ],
        },
        actor,
        { post: true, manager },
      );
      return { status: 'posted', entryId: entry.id, entryNumber: entry.entryNumber };
    } catch (e: any) {
      // Unique-index hit = another request posted it first → treat as done.
      if (e?.code === '23505') {
        const dup = await this.findLive(this.dataSource.manager, SOURCE_BOOKING_PAYMENT, paymentId);
        if (dup) return { status: 'already_posted', entryId: dup.id, entryNumber: dup.entryNumber };
      }
      const reason = e?.response?.message ?? e?.message ?? 'Unknown error';
      const text = Array.isArray(reason) ? reason.join('; ') : String(reason);
      this.logger.warn(`Could not post booking payment ${paymentId}: ${text}`);
      return { status: 'failed', reason: text };
    }
  }

  /**
   * Delete a booking payment and take it out of the ledger, in ONE transaction: if the ledger entry cannot be
   * reversed (closed period …) the payment is kept and the error reaches the user.
   * A payment that had been applied to booked revenue also has that revenue entry reversed and posted again.
   */
  async deleteBookingPayment(paymentId: string, actor: FinanceActor | null): Promise<{ revenue?: PostingOutcome }> {
    const repostBookingId = await this.dataSource.transaction(async (manager) => {
      const rows: Array<{ booking_id: string; payment_number: string }> = await manager.query(
        `SELECT booking_id, payment_number FROM "booking_schema"."booking_payments" WHERE id = $1 FOR UPDATE`,
        [paymentId],
      );
      const p = rows[0];
      if (!p) throw new NotFoundException(`Payment with ID ${paymentId} not found`);

      let repost: string | null = null;
      const live = await this.findLive(manager, SOURCE_BOOKING_PAYMENT, paymentId);
      if (live?.status === 'posted') {
        const revenue = await this.findLive(manager, SOURCE_BOOKING_REVENUE, p.booking_id);
        if (revenue) {
          const advances = await this.accounts.findBySystemKey('CUSTOMER_ADVANCES');
          const applied: unknown[] = await manager.query(
            `SELECT 1 FROM "finance_schema"."journal_lines"
              WHERE journal_entry_id = $1 AND account_id = $2 AND credit > 0 LIMIT 1`,
            [live.id, advances.id],
          );
          if (applied.length) {
            await this.journal.reverse(revenue.id, { reason: `Payment ${p.payment_number} deleted` }, actor, { force: true, manager });
            repost = p.booking_id;
          }
        }
        await this.journal.reverse(live.id, { reason: `Payment ${p.payment_number} deleted` }, actor, { force: true, manager });
      } else if (live) {
        await manager.delete(JournalEntry, live.id); // a draft: nothing was posted
      }

      await manager.query(`DELETE FROM "booking_schema"."booking_payments" WHERE id = $1`, [paymentId]);
      this.logger.log(`Booking payment ${p.payment_number} deleted by ${actor?.id ?? 'unknown'}`);
      return repost;
    });
    return repostBookingId ? { revenue: await this.syncBookingRevenue(repostBookingId, actor) } : {};
  }

  /** Completed payments that have no live journal entry yet (oldest first). */
  async listUnpostedPayments(limit = 200): Promise<Array<{ id: string; paymentNumber: string; paymentDate: string }>> {
    const rows: Array<{ id: string; payment_number: string; payment_date: string | Date }> = await this.dataSource.query(
      `SELECT p.id, p.payment_number, p.payment_date
         FROM "booking_schema"."booking_payments" p
        WHERE p.status = 'completed' AND p.amount > 0
          AND NOT EXISTS (
            SELECT 1 FROM "finance_schema"."journal_entries" e
             WHERE e.source_type = $1 AND e.source_id = p.id
               AND e.status <> 'reversed' AND e.reversal_of_id IS NULL)
        ORDER BY p.payment_date ASC, p.created_at ASC
        LIMIT $2`,
      [SOURCE_BOOKING_PAYMENT, limit],
    );
    return rows.map((r) => ({ id: r.id, paymentNumber: r.payment_number, paymentDate: toYmd(r.payment_date) }));
  }

  async countUnpostedPayments(): Promise<number> {
    const rows: Array<{ n: string }> = await this.dataSource.query(
      `SELECT COUNT(*)::text AS n
         FROM "booking_schema"."booking_payments" p
        WHERE p.status = 'completed' AND p.amount > 0
          AND NOT EXISTS (
            SELECT 1 FROM "finance_schema"."journal_entries" e
             WHERE e.source_type = $1 AND e.source_id = p.id
               AND e.status <> 'reversed' AND e.reversal_of_id IS NULL)`,
      [SOURCE_BOOKING_PAYMENT],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Post every outstanding payment (history from before Finance was switched on, or earlier failures). */
  async backfillBookingPayments(actor: FinanceActor | null, limit = 200) {
    const pending = await this.listUnpostedPayments(limit);
    let posted = 0;
    const failed: Array<{ paymentNumber: string; reason: string }> = [];
    for (const p of pending) {
      const r = await this.postBookingPayment(p.id, actor);
      if (r.status === 'posted' || r.status === 'already_posted') posted++;
      else if (r.status === 'failed') failed.push({ paymentNumber: p.paymentNumber, reason: r.reason });
    }
    const remaining = await this.countUnpostedPayments();
    return { attempted: pending.length, posted, failed, remaining };
  }

  // ── Vendor invoices ────────────────────────────────────────────────────────

  /**
   * Bring the ledger in line with a vendor invoice's current state. Idempotent —
   * call it after any approve / correct / reopen and it does the right thing.
   */
  async syncVendorInvoice(invoiceId: string, actor: FinanceActor | null): Promise<PostingOutcome> {
    try {
      const rows: Array<{
        id: string; booking_id: string; section: string; vendor_id: string | null; vendor_name: string;
        invoice_number: string; received_date: string | Date; amount: string; currency: string; status: string;
        booking_number: string | null;
      }> = await this.dataSource.query(
        `SELECT i.id, i.booking_id, i.section, i.vendor_id, i.vendor_name, i.invoice_number,
                i.received_date, i.amount, i.currency, i.status, b.booking_number
           FROM "booking_schema"."booking_vendor_invoices" i
           LEFT JOIN "booking_schema"."bookings" b ON b.id = i.booking_id
          WHERE i.id = $1`,
        [invoiceId],
      );
      const inv = rows[0];
      if (!inv) return { status: 'skipped', reason: 'Vendor invoice not found' };

      const live = await this.findLive(this.dataSource.manager, SOURCE_VENDOR_INVOICE, inv.id);
      const amount = Number(inv.amount);
      const currency = (inv.currency ?? '').toUpperCase();

      // Not approved (or nothing to book) → make sure nothing stays posted.
      if (inv.status !== 'approved' || !(amount > 0)) {
        if (!live) return { status: 'skipped', reason: 'Invoice is not approved' };
        const rev = await this.journal.reverse(
          live.id,
          { reason: `Vendor invoice ${inv.invoice_number} ${inv.status !== 'approved' ? 'sent back to pending' : 'has no amount'}` },
          actor,
          { force: true },
        );
        return { status: 'reversed', entryId: rev.id, entryNumber: rev.entryNumber };
      }

      // Already posted and still matches → nothing to do.
      if (
        live &&
        Number(live.totalDebit) === amount &&
        live.currency.toUpperCase() === currency &&
        (live.reference ?? '') === inv.invoice_number
      ) {
        return { status: 'already_posted', entryId: live.id, entryNumber: live.entryNumber };
      }

      const [costAcc, apAcc] = await Promise.all([
        this.accounts.findBySystemKey(SECTION_COST_ACCOUNT[inv.section] ?? 'COST_OTHER'),
        this.accounts.findBySystemKey('ACCOUNTS_PAYABLE'),
      ]);
      const label = inv.booking_number ? ` — ${inv.booking_number}` : '';
      const input = {
        entryDate: toYmd(inv.received_date) || todayYmd(),
        description: `Vendor invoice ${inv.invoice_number} — ${inv.vendor_name} (${inv.section})${label}`,
        reference: inv.invoice_number,
        currency: inv.currency,
        bookingId: inv.booking_id,
        source: 'transaction' as const,
        sourceType: SOURCE_VENDOR_INVOICE,
        sourceId: inv.id,
        lines: [
          {
            accountId: costAcc.id,
            description: `${inv.section} cost${label}`,
            debit: amount,
            bookingId: inv.booking_id,
            vendorId: inv.vendor_id,
            partyName: inv.vendor_name,
          },
          {
            accountId: apAcc.id,
            description: `Payable to ${inv.vendor_name}`,
            credit: amount,
            bookingId: inv.booking_id,
            vendorId: inv.vendor_id,
            partyName: inv.vendor_name,
          },
        ],
      };

      // Reverse-then-post in ONE transaction so a failure never leaves the books half-corrected.
      return await this.dataSource.transaction(async (manager) => {
        if (live) {
          await this.journal.reverse(
            live.id,
            { reason: `Vendor invoice ${inv.invoice_number} corrected` },
            actor,
            { force: true, manager },
          );
        }
        const entry = await this.journal.createEntry(input, actor, { post: true, manager });
        return {
          status: live ? ('reposted' as const) : ('posted' as const),
          entryId: entry.id,
          entryNumber: entry.entryNumber,
        };
      });
    } catch (e: any) {
      if (e?.code === '23505') {
        const dup = await this.findLive(this.dataSource.manager, SOURCE_VENDOR_INVOICE, invoiceId);
        if (dup) return { status: 'already_posted', entryId: dup.id, entryNumber: dup.entryNumber };
      }
      const reason = e?.response?.message ?? e?.message ?? 'Unknown error';
      const text = Array.isArray(reason) ? reason.join('; ') : String(reason);
      this.logger.warn(`Could not sync vendor invoice ${invoiceId}: ${text}`);
      return { status: 'failed', reason: text };
    }
  }

  private unpostedInvoicesSql(select: string, tail = '') {
    return `SELECT ${select}
         FROM "booking_schema"."booking_vendor_invoices" i
        WHERE i.status = 'approved' AND i.amount > 0
          AND NOT EXISTS (
            SELECT 1 FROM "finance_schema"."journal_entries" e
             WHERE e.source_type = $1 AND e.source_id = i.id
               AND e.status <> 'reversed' AND e.reversal_of_id IS NULL) ${tail}`;
  }

  async countUnpostedVendorInvoices(): Promise<number> {
    const rows: Array<{ n: string }> = await this.dataSource.query(
      this.unpostedInvoicesSql('COUNT(*)::text AS n'),
      [SOURCE_VENDOR_INVOICE],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Approved vendor invoices with no live entry (approved before Finance was on, or earlier failures). */
  async backfillVendorInvoices(actor: FinanceActor | null, limit = 200) {
    const pending: Array<{ id: string; invoice_number: string }> = await this.dataSource.query(
      this.unpostedInvoicesSql('i.id, i.invoice_number', 'ORDER BY i.received_date ASC, i.created_at ASC LIMIT $2'),
      [SOURCE_VENDOR_INVOICE, limit],
    );
    let posted = 0;
    const failed: Array<{ paymentNumber: string; reason: string }> = [];
    for (const row of pending) {
      const r = await this.syncVendorInvoice(row.id, actor);
      if (r.status === 'failed') failed.push({ paymentNumber: `Invoice ${row.invoice_number}`, reason: r.reason });
      else posted++;
    }
    return { attempted: pending.length, posted, failed, remaining: await this.countUnpostedVendorInvoices() };
  }

  /** Everything waiting to be posted — payments and vendor invoices. */
  async backfillAll(actor: FinanceActor | null) {
    const pay = await this.backfillBookingPayments(actor);
    const inv = await this.backfillVendorInvoices(actor);
    // Revenue last: it applies the advances the payments above just created.
    const rev = await this.backfillRevenue(actor);
    return {
      attempted: pay.attempted + inv.attempted + rev.attempted,
      posted: pay.posted + inv.posted + rev.posted,
      failed: [...pay.failed, ...inv.failed, ...rev.failed],
      remaining: pay.remaining + inv.remaining + rev.remaining,
    };
  }

  // ── Booking revenue ────────────────────────────────────────────────────────

  /**
   * Book (or correct, or take back) a booking's revenue. Idempotent.
   * Entry: Dr Customer Advances (what the customer already paid, up to the total)
   *        Dr Accounts Receivable (the rest)      Cr Tour Revenue (booking total).
   * The booking id doubles as the source id, so there is at most one live revenue entry per booking.
   */
  async syncBookingRevenue(bookingId: string, actor: FinanceActor | null): Promise<PostingOutcome> {
    try {
      const rows: Array<{
        id: string; status: string; total_amount: string; currency: string; booking_number: string | null;
        customer_id: string | null; customer_name: string | null; return_date: string | Date | null;
      }> = await this.dataSource.query(
        `SELECT id, status::text AS status, total_amount, currency, booking_number, customer_id, customer_name, return_date
           FROM "booking_schema"."bookings" WHERE id = $1`,
        [bookingId],
      );
      const b = rows[0];
      if (!b) return { status: 'skipped', reason: 'Booking not found' };

      const total = Number(b.total_amount);
      const currency = (b.currency ?? '').toUpperCase();
      const returnYmd = b.return_date ? toYmd(b.return_date) : null;
      const today = todayYmd();
      const due =
        REVENUE_RECOGNITION.statuses.includes(b.status) &&
        total > 0 &&
        (!REVENUE_RECOGNITION.afterReturnDate || (!!returnYmd && returnYmd <= today));

      const live = await this.findLive(this.dataSource.manager, SOURCE_BOOKING_REVENUE, b.id);

      if (!due) {
        if (!live) return { status: 'skipped', reason: 'Revenue is not due yet' };
        const rev = await this.journal.reverse(
          live.id,
          { reason: `Booking ${b.booking_number ?? ''} is no longer eligible for revenue (${b.status})`.trim() },
          actor,
          { force: true },
        );
        return { status: 'reversed', entryId: rev.id, entryNumber: rev.entryNumber };
      }
      if (live && Number(live.totalCredit) === total && live.currency.toUpperCase() === currency) {
        return { status: 'already_posted', entryId: live.id, entryNumber: live.entryNumber };
      }

      const [advAcc, arAcc, revAcc] = await Promise.all([
        this.accounts.findBySystemKey('CUSTOMER_ADVANCES'),
        this.accounts.findBySystemKey('ACCOUNTS_RECEIVABLE'),
        this.accounts.findBySystemKey('TOUR_REVENUE'),
      ]);
      const label = b.booking_number ? ` — ${b.booking_number}` : '';
      const party = { customerId: b.customer_id, partyName: b.customer_name, bookingId: b.id };

      return await this.dataSource.transaction(async (manager) => {
        if (live) {
          await this.journal.reverse(live.id, { reason: 'Booking total changed' }, actor, { force: true, manager });
        }
        // Advances held for this booking, in the booking's currency (computed AFTER any reversal above).
        const held: Array<{ held: string }> = await manager.query(
          `SELECT COALESCE(SUM(l.credit - l.debit),0)::text AS held
             FROM "finance_schema"."journal_lines" l
             JOIN "finance_schema"."journal_entries" e ON e.id = l.journal_entry_id
            WHERE l.booking_id = $1 AND l.account_id = $2 AND UPPER(e.currency) = $3
              AND e.status IN ('posted','reversed')`,
          [b.id, advAcc.id, currency],
        );
        const advances = Math.min(total, Math.max(0, Math.round(Number(held[0]?.held ?? 0) * 100) / 100));
        const receivable = Math.round((total - advances) * 100) / 100;

        const lines = [
          ...(advances > 0
            ? [{ accountId: advAcc.id, description: `Advances applied${label}`, debit: advances, ...party }]
            : []),
          ...(receivable > 0
            ? [{ accountId: arAcc.id, description: `Balance receivable${label}`, debit: receivable, ...party }]
            : []),
          { accountId: revAcc.id, description: `Revenue${label}`, credit: total, ...party },
        ];
        const entry = await this.journal.createEntry(
          {
            entryDate: REVENUE_RECOGNITION.afterReturnDate && returnYmd ? returnYmd : today,
            description: `Revenue recognised — booking${label}${b.customer_name ? ` (${b.customer_name})` : ''}`,
            reference: b.booking_number,
            currency: b.currency,
            bookingId: b.id,
            source: 'transaction',
            sourceType: SOURCE_BOOKING_REVENUE,
            sourceId: b.id,
            lines,
          },
          actor,
          { post: true, manager },
        );
        return {
          status: live ? ('reposted' as const) : ('posted' as const),
          entryId: entry.id,
          entryNumber: entry.entryNumber,
        };
      });
    } catch (e: any) {
      if (e?.code === '23505') {
        const dup = await this.findLive(this.dataSource.manager, SOURCE_BOOKING_REVENUE, bookingId);
        if (dup) return { status: 'already_posted', entryId: dup.id, entryNumber: dup.entryNumber };
      }
      const reason = e?.response?.message ?? e?.message ?? 'Unknown error';
      const text = Array.isArray(reason) ? reason.join('; ') : String(reason);
      this.logger.warn(`Could not sync revenue for booking ${bookingId}: ${text}`);
      return { status: 'failed', reason: text };
    }
  }

  /** WHERE-clause for bookings whose revenue is due but not booked. $1 = source type, $2 = statuses. */
  private unpostedRevenueWhere(): string {
    return `b.status::text = ANY($2) AND b.total_amount > 0
          ${REVENUE_RECOGNITION.afterReturnDate ? 'AND b.return_date IS NOT NULL AND b.return_date <= CURRENT_DATE' : ''}
          AND NOT EXISTS (
            SELECT 1 FROM "finance_schema"."journal_entries" e
             WHERE e.source_type = $1 AND e.source_id = b.id
               AND e.status <> 'reversed' AND e.reversal_of_id IS NULL)`;
  }

  async countUnpostedRevenue(): Promise<number> {
    const rows: Array<{ n: string }> = await this.dataSource.query(
      `SELECT COUNT(*)::text AS n FROM "booking_schema"."bookings" b WHERE ${this.unpostedRevenueWhere()}`,
      [SOURCE_BOOKING_REVENUE, REVENUE_RECOGNITION.statuses],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Book revenue for every booking that is due and has none yet. Run daily and from "Post pending". */
  async backfillRevenue(actor: FinanceActor | null, limit = 200) {
    const pending: Array<{ id: string; booking_number: string }> = await this.dataSource.query(
      `SELECT b.id, b.booking_number FROM "booking_schema"."bookings" b
        WHERE ${this.unpostedRevenueWhere()} ORDER BY b.return_date ASC NULLS LAST LIMIT $3`,
      [SOURCE_BOOKING_REVENUE, REVENUE_RECOGNITION.statuses, limit],
    );
    let posted = 0;
    const failed: Array<{ paymentNumber: string; reason: string }> = [];
    for (const row of pending) {
      const r = await this.syncBookingRevenue(row.id, actor);
      if (r.status === 'failed') failed.push({ paymentNumber: `Booking ${row.booking_number}`, reason: r.reason });
      else posted++;
    }
    return { attempted: pending.length, posted, failed, remaining: await this.countUnpostedRevenue() };
  }

  // ── Per booking ────────────────────────────────────────────────────────────

  /** Unposted payments and approved vendor invoices on ONE booking. */
  async pendingForBooking(bookingId: string) {
    const [payments, invoices]: [Array<{ id: string; payment_number: string; amount: string; currency: string }>, Array<{ id: string; invoice_number: string; vendor_name: string; amount: string; currency: string }>] =
      await Promise.all([
        this.dataSource.query(
          `SELECT p.id, p.payment_number, p.amount, p.currency
             FROM "booking_schema"."booking_payments" p
            WHERE p.booking_id = $2 AND p.status = 'completed' AND p.amount > 0
              AND NOT EXISTS (SELECT 1 FROM "finance_schema"."journal_entries" e
                               WHERE e.source_type = $1 AND e.source_id = p.id
                                 AND e.status <> 'reversed' AND e.reversal_of_id IS NULL)
            ORDER BY p.payment_date ASC`,
          [SOURCE_BOOKING_PAYMENT, bookingId],
        ),
        this.dataSource.query(
          `SELECT i.id, i.invoice_number, i.vendor_name, i.amount, i.currency
             FROM "booking_schema"."booking_vendor_invoices" i
            WHERE i.booking_id = $2 AND i.status = 'approved' AND i.amount > 0
              AND NOT EXISTS (SELECT 1 FROM "finance_schema"."journal_entries" e
                               WHERE e.source_type = $1 AND e.source_id = i.id
                                 AND e.status <> 'reversed' AND e.reversal_of_id IS NULL)
            ORDER BY i.received_date ASC`,
          [SOURCE_VENDOR_INVOICE, bookingId],
        ),
      ]);
    const revenue: Array<{ id: string; booking_number: string; total_amount: string; currency: string }> =
      await this.dataSource.query(
        `SELECT b.id, b.booking_number, b.total_amount, b.currency FROM "booking_schema"."bookings" b
          WHERE b.id = $3 AND ${this.unpostedRevenueWhere()}`,
        [SOURCE_BOOKING_REVENUE, REVENUE_RECOGNITION.statuses, bookingId],
      );
    return {
      revenue: revenue.map((r) => ({ id: r.id, label: r.booking_number, amount: Number(r.total_amount), currency: r.currency })),
      payments: payments.map((r) => ({ id: r.id, label: r.payment_number, amount: Number(r.amount), currency: r.currency })),
      vendorInvoices: invoices.map((r) => ({ id: r.id, label: `${r.invoice_number} — ${r.vendor_name}`, amount: Number(r.amount), currency: r.currency })),
    };
  }

  /** Post whatever is pending on one booking and say what happened to each item. */
  async postPendingForBooking(bookingId: string, actor: FinanceActor | null) {
    const pending = await this.pendingForBooking(bookingId);
    const results: Array<{ kind: 'payment' | 'vendor_invoice' | 'revenue'; label: string; outcome: PostingOutcome }> = [];
    for (const p of pending.payments) {
      results.push({ kind: 'payment', label: p.label, outcome: await this.postBookingPayment(p.id, actor) });
    }
    for (const i of pending.vendorInvoices) {
      results.push({ kind: 'vendor_invoice', label: i.label, outcome: await this.syncVendorInvoice(i.id, actor) });
    }
    for (const r of pending.revenue) {
      results.push({ kind: 'revenue', label: `Revenue ${r.label}`, outcome: await this.syncBookingRevenue(r.id, actor) });
    }
    return {
      attempted: results.length,
      posted: results.filter((r) => r.outcome.status === 'posted' || r.outcome.status === 'already_posted').length,
      failed: results
        .filter((r) => r.outcome.status === 'failed')
        .map((r) => ({ paymentNumber: r.label, reason: (r.outcome as { reason: string }).reason })),
      remaining: 0,
    };
  }

  private findLive(em: EntityManager, sourceType: string, sourceId: string) {
    return em
      .createQueryBuilder(JournalEntry, 'e')
      .where('e.sourceType = :sourceType AND e.sourceId = :sourceId', { sourceType, sourceId })
      .andWhere("e.status <> 'reversed'")
      .andWhere('e.reversalOfId IS NULL')
      .getOne();
  }
}