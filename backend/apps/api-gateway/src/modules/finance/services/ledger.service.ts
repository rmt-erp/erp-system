import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Account } from '../entities/account.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { ACCOUNT_TYPES, NORMAL_BALANCE } from '../constants/finance.constants';
import { LedgerQueryDto, TrialBalanceQueryDto } from '../dto/journal.dto';
import { fromCents, toCents } from '../utils/money.util';
import { FinanceContextService, todayYmd } from './finance-context.service';

/** Posted + reversed entries both count — a reversal nets the original out. */
const COUNTED = "e.status IN ('posted','reversed')";

@Injectable()
export class LedgerService {
  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(JournalLine) private readonly lines: Repository<JournalLine>,
    private readonly ctx: FinanceContextService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /** Account ledger: opening balance, every line, running balance. Base currency. */
  async accountLedger(accountId: string, q: LedgerQueryDto) {
    const account = await this.accounts.findOne({ where: { id: accountId } });
    if (!account) throw new NotFoundException(`Account ${accountId} not found`);
    const normal = NORMAL_BALANCE[account.type];
    const sign = (debitC: number, creditC: number) => (normal === 'debit' ? debitC - creditC : creditC - debitC);

    // A heading account shows everything beneath it.
    const all = await this.accounts.find({ select: ['id', 'parentId'] });
    const ids = new Set<string>([accountId]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const a of all) {
        if (a.parentId && ids.has(a.parentId) && !ids.has(a.id)) {
          ids.add(a.id);
          grew = true;
        }
      }
    }
    const idList = [...ids];

    let openingC = 0;
    if (q.from) {
      const o = await this.lines
        .createQueryBuilder('l')
        .innerJoin('l.journalEntry', 'e')
        .select('COALESCE(SUM(l.baseDebit),0)', 'debit')
        .addSelect('COALESCE(SUM(l.baseCredit),0)', 'credit')
        .where(COUNTED)
        .andWhere('l.accountId IN (:...idList)', { idList })
        .andWhere('e.entryDate < :from', { from: q.from })
        .andWhere(q.bookingId ? 'l.bookingId = :bk' : '1=1', { bk: q.bookingId })
        .getRawOne();
      openingC = sign(toCents(o.debit), toCents(o.credit));
    }

    const qb = this.lines
      .createQueryBuilder('l')
      .innerJoinAndSelect('l.journalEntry', 'e')
      .innerJoinAndSelect('l.account', 'a')
      .where(COUNTED)
      .andWhere('l.accountId IN (:...idList)', { idList })
      .orderBy('e.entryDate', 'ASC')
      .addOrderBy('e.entryNumber', 'ASC')
      .addOrderBy('l.lineNumber', 'ASC');
    if (q.from) qb.andWhere('e.entryDate >= :from', { from: q.from });
    if (q.to) qb.andWhere('e.entryDate <= :to', { to: q.to });
    if (q.bookingId) qb.andWhere('l.bookingId = :bk', { bk: q.bookingId });
    const found = await qb.getMany();

    let running = openingC;
    let totalDebitC = 0;
    let totalCreditC = 0;
    const rows = found.map((l) => {
      const d = toCents(l.baseDebit);
      const c = toCents(l.baseCredit);
      totalDebitC += d;
      totalCreditC += c;
      running += sign(d, c);
      return {
        lineId: l.id,
        date: l.journalEntry.entryDate,
        entryId: l.journalEntryId,
        entryNumber: l.journalEntry.entryNumber,
        entryStatus: l.journalEntry.status,
        source: l.journalEntry.source,
        reference: l.journalEntry.reference,
        description: l.description || l.journalEntry.description,
        accountCode: l.account.code,
        accountName: l.account.name,
        bookingId: l.bookingId,
        partyName: l.partyName,
        currency: l.journalEntry.currency,
        debit: l.baseDebit,
        credit: l.baseCredit,
        foreignDebit: l.debit,
        foreignCredit: l.credit,
        balance: fromCents(running),
      };
    });

    return {
      account: { id: account.id, code: account.code, name: account.name, type: account.type, isGroup: account.isGroup },
      baseCurrency: await this.ctx.getBaseCurrency(),
      from: q.from ?? null,
      to: q.to ?? null,
      normalBalance: normal,
      openingBalance: fromCents(openingC),
      totalDebit: fromCents(totalDebitC),
      totalCredit: fromCents(totalCreditC),
      closingBalance: fromCents(running),
      rows,
    };
  }

  /**
   * Trial balance in base currency. Cumulative up to `asOf`; pass `from` to see
   * period movement instead. Each account's net lands in the debit or credit column.
   */
  async trialBalance(q: TrialBalanceQueryDto) {
    const asOf = q.asOf ?? todayYmd();
    // Show every account by default — an account with a zero balance is still part of the books.
    const hideZero = q.hideZero ?? false;

    const qb = this.lines
      .createQueryBuilder('l')
      .innerJoin('l.journalEntry', 'e')
      .select('l.accountId', 'accountId')
      .addSelect('COALESCE(SUM(l.baseDebit),0)', 'debit')
      .addSelect('COALESCE(SUM(l.baseCredit),0)', 'credit')
      .where(COUNTED)
      .andWhere('e.entryDate <= :asOf', { asOf })
      .groupBy('l.accountId');
    if (q.from) qb.andWhere('e.entryDate >= :from', { from: q.from });
    const sums = new Map<string, { debit: number; credit: number }>();
    for (const r of await qb.getRawMany()) {
      sums.set(r.accountId, { debit: toCents(r.debit), credit: toCents(r.credit) });
    }

    const accounts = await this.accounts.find({ where: { isGroup: false }, order: { code: 'ASC' } });
    let totalDebitC = 0;
    let totalCreditC = 0;
    const rows = [] as Array<{
      accountId: string;
      code: string;
      name: string;
      type: string;
      isActive: boolean;
      periodDebit: number;
      periodCredit: number;
      debit: number;
      credit: number;
    }>;
    for (const a of accounts) {
      const s = sums.get(a.id) ?? { debit: 0, credit: 0 };
      const net = s.debit - s.credit;
      const debitC = net > 0 ? net : 0;
      const creditC = net < 0 ? -net : 0;
      if (hideZero && s.debit === 0 && s.credit === 0) continue;
      if (hideZero && net === 0 && !a.isActive) continue;
      totalDebitC += debitC;
      totalCreditC += creditC;
      rows.push({
        accountId: a.id,
        code: a.code,
        name: a.name,
        type: a.type,
        isActive: a.isActive,
        periodDebit: fromCents(s.debit),
        periodCredit: fromCents(s.credit),
        debit: fromCents(debitC),
        credit: fromCents(creditC),
      });
    }

    const byType = ACCOUNT_TYPES.map((t) => {
      const group = rows.filter((r) => r.type === t);
      return {
        type: t,
        debit: fromCents(group.reduce((s, r) => s + toCents(r.debit), 0)),
        credit: fromCents(group.reduce((s, r) => s + toCents(r.credit), 0)),
      };
    });

    return {
      baseCurrency: await this.ctx.getBaseCurrency(),
      asOf,
      from: q.from ?? null,
      rows,
      byType,
      totalDebit: fromCents(totalDebitC),
      totalCredit: fromCents(totalCreditC),
      isBalanced: totalDebitC === totalCreditC,
      difference: fromCents(totalDebitC - totalCreditC),
    };
  }

  /**
   * Everything the ledger knows about ONE booking, in base currency.
   * Reversed originals and their reversals are both counted, so they net to zero.
   *   customerAdvances  money received from the customer, not yet earned (credit-side net)
   *   cashAndBank       what actually landed in cash / bank accounts (debit-side net)
   *   vendorCosts       direct costs booked from approved vendor invoices (debit-side net)
   *   payableToVendors  still owed to vendors on this booking (credit-side net)
   *   receivable        still owed by the customer (debit-side net)
   *   revenue           revenue recognised on this booking (credit-side net)
   *   grossProfit       revenue − vendorCosts  (only approved vendor invoices are costs so far)
   */
  async bookingSummary(bookingId: string) {
    const base = await this.ctx.getBaseCurrency();
    const totals: Array<{ type: string; sub_type: string | null; debit: string; credit: string }> = await this.dataSource.query(
      `SELECT a.type, a.sub_type,
              COALESCE(SUM(l.base_debit),0)::text AS debit, COALESCE(SUM(l.base_credit),0)::text AS credit
         FROM "finance_schema"."journal_lines" l
         JOIN "finance_schema"."journal_entries" e ON e.id = l.journal_entry_id
         JOIN "finance_schema"."accounts" a ON a.id = l.account_id
        WHERE l.booking_id = $1 AND e.status IN ('posted','reversed')
        GROUP BY a.type, a.sub_type`,
      [bookingId],
    );
    const net = (pick: (r: (typeof totals)[number]) => boolean, side: 'debit' | 'credit') =>
      fromCents(
        totals.filter(pick).reduce((c, r) => c + (side === 'debit' ? toCents(r.debit) - toCents(r.credit) : toCents(r.credit) - toCents(r.debit)), 0),
      );

    const entries = await this.dataSource.query(
      `SELECT e.id, e.entry_number AS "entryNumber", e.entry_date AS "entryDate", e.description, e.reference,
              e.source, e.source_type AS "sourceType", e.status, e.currency,
              e.total_debit::float AS "totalDebit", e.reversal_of_id AS "reversalOfId"
         FROM "finance_schema"."journal_entries" e
        WHERE e.booking_id = $1 AND e.status IN ('posted','reversed')
        ORDER BY e.entry_date DESC, e.entry_number DESC
        LIMIT 200`,
      [bookingId],
    );

    const revenue = net((r) => r.type === 'revenue', 'credit');
    const vendorCosts = net((r) => r.type === 'expense', 'debit');
    return {
      baseCurrency: base,
      totals: {
        customerAdvances: net((r) => r.sub_type === 'customer_advance', 'credit'),
        cashAndBank: net((r) => r.sub_type === 'cash' || r.sub_type === 'bank', 'debit'),
        vendorCosts,
        payableToVendors: net((r) => r.sub_type === 'accounts_payable', 'credit'),
        receivable: net((r) => r.sub_type === 'accounts_receivable', 'debit'),
        revenue,
        grossProfit: fromCents(toCents(revenue) - toCents(vendorCosts)),
      },
      entries,
    };
  }
}