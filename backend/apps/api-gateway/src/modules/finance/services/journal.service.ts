import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { SequenceService } from '@app/common';
import { Account } from '../entities/account.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { JOURNAL_NUMBER_PREFIX, type JournalSource } from '../constants/finance.constants';
import {
  CreateJournalEntryDto,
  JournalLineDto,
  JournalQueryDto,
  ReverseJournalEntryDto,
  UpdateJournalEntryDto,
} from '../dto/journal.dto';
import { fromCents, toCents } from '../utils/money.util';
import { actorName, type FinanceActor } from '../finance.types';
import { FinanceContextService, todayYmd } from './finance-context.service';

/** Everything needed to write one entry — also the contract later phases post through. */
export interface EntryInput {
  entryDate: string;
  description: string;
  reference?: string | null;
  currency?: string;
  exchangeRate?: number;
  bookingId?: string | null;
  lines: JournalLineDto[];
  source?: JournalSource;
  sourceType?: string | null;
  sourceId?: string | null;
  reversalOfId?: string | null;
}

export interface EntryOptions {
  /** Post immediately (validates balance + open period). Default false → draft. */
  post?: boolean;
  /** Join an outer transaction (used by auto-posting from other services). */
  manager?: EntityManager;
}

/** Sources a person may reverse from the Journal screen. System-written entries
 *  must be undone by cancelling the originating record instead. */
const MANUALLY_REVERSIBLE: JournalSource[] = ['manual', 'opening'];

@Injectable()
export class JournalService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sequence: SequenceService,
    private readonly ctx: FinanceContextService,
  ) {}

  // ── Create / update / delete (drafts) ──────────────────────────────────────

  create(dto: CreateJournalEntryDto, actor: FinanceActor | null, opts: EntryOptions = {}) {
    return this.createEntry(
      {
        entryDate: dto.entryDate,
        description: dto.description,
        reference: dto.reference,
        currency: dto.currency,
        exchangeRate: dto.exchangeRate,
        bookingId: dto.bookingId,
        lines: dto.lines,
        source: 'manual',
      },
      actor,
      opts,
    );
  }

  /**
   * Core writer. Public so transactions / banking / expenses can post through
   * the exact same validation (balanced, open period, postable accounts).
   */
  async createEntry(input: EntryInput, actor: FinanceActor | null, opts: EntryOptions = {}): Promise<JournalEntry> {
    const run = async (manager: EntityManager) => {
      const base = await this.ctx.getBaseCurrency();
      const currency = (input.currency ?? base).toUpperCase();
      const rate = currency === base ? 1 : (input.exchangeRate ?? (await this.ctx.resolveRate(currency, input.entryDate)));

      await this.assertBooking(manager, input.bookingId);
      const prepared = await this.prepareLines(manager, input.lines, rate, !!opts.post);

      const period = opts.post ? await this.ctx.assertPostable(input.entryDate) : null;
      const now = new Date();
      const entry = manager.create(JournalEntry, {
        entryNumber: await this.sequence.getNextSequence(JOURNAL_NUMBER_PREFIX),
        entryDate: input.entryDate,
        fiscalYearId: period?.fiscalYearId ?? null,
        accountingPeriodId: period?.accountingPeriodId ?? null,
        description: input.description.trim(),
        reference: input.reference?.trim() || null,
        source: input.source ?? 'manual',
        sourceType: input.sourceType ?? null,
        sourceId: input.sourceId ?? null,
        bookingId: input.bookingId ?? null,
        status: opts.post ? 'posted' : 'draft',
        currency,
        exchangeRate: rate,
        totalDebit: prepared.totalDebit,
        totalCredit: prepared.totalCredit,
        reversalOfId: input.reversalOfId ?? null,
        postedAt: opts.post ? now : null,
        postedById: opts.post ? (actor?.id ?? null) : null,
        postedByName: opts.post ? actorName(actor) : null,
        createdById: actor?.id ?? null,
        createdByName: actorName(actor),
      });
      const saved = await manager.save(JournalEntry, entry);
      await manager.save(
        JournalLine,
        prepared.rows.map((r) => manager.create(JournalLine, { ...r, journalEntryId: saved.id })),
      );
      return this.loadDetail(manager, saved.id);
    };
    return opts.manager ? run(opts.manager) : this.dataSource.transaction(run);
  }

  async update(id: string, dto: UpdateJournalEntryDto): Promise<JournalEntry> {
    return this.dataSource.transaction(async (manager) => {
      const entry = await manager.findOne(JournalEntry, { where: { id } });
      if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
      if (entry.status !== 'draft') throw new BadRequestException('Only draft entries can be edited');
      if (entry.source !== 'manual') throw new BadRequestException('System-generated entries cannot be edited');

      const base = await this.ctx.getBaseCurrency();
      const entryDate = dto.entryDate ?? entry.entryDate;
      const currency = (dto.currency ?? entry.currency).toUpperCase();
      let rate = dto.exchangeRate ?? entry.exchangeRate;
      if (currency === base) rate = 1;
      else if (dto.exchangeRate == null && (dto.currency || dto.entryDate)) {
        rate = await this.ctx.resolveRate(currency, entryDate);
      }
      if (dto.bookingId !== undefined) await this.assertBooking(manager, dto.bookingId);

      const lineInput =
        dto.lines ??
        (await manager.find(JournalLine, { where: { journalEntryId: id }, order: { lineNumber: 'ASC' } })).map(
          (l) => ({
            accountId: l.accountId,
            description: l.description,
            debit: l.debit,
            credit: l.credit,
            bookingId: l.bookingId,
            costCentreId: l.costCentreId,
            vendorId: l.vendorId,
            customerId: l.customerId,
            partyName: l.partyName,
          }),
        );
      const prepared = await this.prepareLines(manager, lineInput, rate, false);

      if (dto.lines || dto.currency || dto.exchangeRate || dto.entryDate) {
        await manager.delete(JournalLine, { journalEntryId: id });
        await manager.save(
          JournalLine,
          prepared.rows.map((r) => manager.create(JournalLine, { ...r, journalEntryId: id })),
        );
      }
      await manager.update(JournalEntry, id, {
        entryDate,
        currency,
        exchangeRate: rate,
        description: dto.description?.trim() ?? entry.description,
        reference: dto.reference !== undefined ? dto.reference?.trim() || null : entry.reference,
        bookingId: dto.bookingId !== undefined ? dto.bookingId : entry.bookingId,
        totalDebit: prepared.totalDebit,
        totalCredit: prepared.totalCredit,
      });
      return this.loadDetail(manager, id);
    });
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const entry = await this.dataSource.manager.findOne(JournalEntry, { where: { id } });
    if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
    if (entry.status !== 'draft') {
      throw new BadRequestException('Posted entries cannot be deleted — reverse them instead');
    }
    await this.dataSource.manager.delete(JournalEntry, id); // lines cascade
    return { deleted: true };
  }

  // ── Post / reverse ─────────────────────────────────────────────────────────

  async post(id: string, actor: FinanceActor | null): Promise<JournalEntry> {
    return this.dataSource.transaction(async (manager) => {
      const entry = await manager.findOne(JournalEntry, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
      if (entry.status !== 'draft') throw new BadRequestException(`Entry is already ${entry.status}`);

      const stored = await manager.find(JournalLine, { where: { journalEntryId: id }, order: { lineNumber: 'ASC' } });
      const prepared = await this.prepareLines(
        manager,
        stored.map((l) => ({
          accountId: l.accountId,
          description: l.description,
          debit: l.debit,
          credit: l.credit,
          bookingId: l.bookingId,
          costCentreId: l.costCentreId,
          vendorId: l.vendorId,
          customerId: l.customerId,
          partyName: l.partyName,
        })),
        entry.exchangeRate,
        true,
      );
      const period = await this.ctx.assertPostable(entry.entryDate);

      await manager.delete(JournalLine, { journalEntryId: id });
      await manager.save(
        JournalLine,
        prepared.rows.map((r) => manager.create(JournalLine, { ...r, journalEntryId: id })),
      );
      await manager.update(JournalEntry, id, {
        status: 'posted',
        fiscalYearId: period.fiscalYearId,
        accountingPeriodId: period.accountingPeriodId,
        totalDebit: prepared.totalDebit,
        totalCredit: prepared.totalCredit,
        postedAt: new Date(),
        postedById: actor?.id ?? null,
        postedByName: actorName(actor),
      });
      return this.loadDetail(manager, id);
    });
  }

  /**
   * Cancel a posted entry by writing a mirror-image entry. The original is
   * marked `reversed`; both stay in the ledger and net to zero.
   * `force` lets system flows (e.g. a cancelled payment) reverse their own entries.
   */
  async reverse(
    id: string,
    dto: ReverseJournalEntryDto,
    actor: FinanceActor | null,
    opts: { force?: boolean; manager?: EntityManager } = {},
  ): Promise<JournalEntry> {
    const run = async (manager: EntityManager) => {
      const orig = await manager.findOne(JournalEntry, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!orig) throw new NotFoundException(`Journal entry ${id} not found`);
      if (orig.status !== 'posted') {
        throw new BadRequestException(
          orig.status === 'reversed' ? 'This entry has already been reversed' : 'Only posted entries can be reversed',
        );
      }
      if (orig.reversalOfId) throw new BadRequestException('A reversal entry cannot itself be reversed');
      if (!opts.force && !MANUALLY_REVERSIBLE.includes(orig.source)) {
        throw new BadRequestException(
          'This entry was created automatically from another record — cancel or reverse that record instead.',
        );
      }

      const reversalDate = dto.reversalDate ?? todayYmd();
      const period = await this.ctx.assertPostable(reversalDate);
      const origLines = await manager.find(JournalLine, { where: { journalEntryId: id }, order: { lineNumber: 'ASC' } });
      const reason = dto.reason?.trim();

      const reversal = await manager.save(
        JournalEntry,
        manager.create(JournalEntry, {
          entryNumber: await this.sequence.getNextSequence(JOURNAL_NUMBER_PREFIX),
          entryDate: reversalDate,
          fiscalYearId: period.fiscalYearId,
          accountingPeriodId: period.accountingPeriodId,
          description: `Reversal of ${orig.entryNumber}${reason ? ` — ${reason}` : ''}`.slice(0, 500),
          reference: orig.entryNumber,
          source: 'reversal',
          sourceType: 'journal_entry',
          sourceId: orig.id,
          bookingId: orig.bookingId,
          status: 'posted',
          currency: orig.currency,
          exchangeRate: orig.exchangeRate,
          totalDebit: orig.totalCredit,
          totalCredit: orig.totalDebit,
          reversalOfId: orig.id,
          postedAt: new Date(),
          postedById: actor?.id ?? null,
          postedByName: actorName(actor),
          createdById: actor?.id ?? null,
          createdByName: actorName(actor),
        }),
      );
      await manager.save(
        JournalLine,
        origLines.map((l) =>
          manager.create(JournalLine, {
            journalEntryId: reversal.id,
            lineNumber: l.lineNumber,
            accountId: l.accountId,
            description: l.description,
            debit: l.credit,
            credit: l.debit,
            // Copy base amounts swapped so the pair nets to exactly zero.
            baseDebit: l.baseCredit,
            baseCredit: l.baseDebit,
            bookingId: l.bookingId,
            costCentreId: l.costCentreId,
            vendorId: l.vendorId,
            customerId: l.customerId,
            partyName: l.partyName,
          }),
        ),
      );
      await manager.update(JournalEntry, id, { status: 'reversed', reversedById: reversal.id });
      return this.loadDetail(manager, reversal.id);
    };
    return opts.manager ? run(opts.manager) : this.dataSource.transaction(run);
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  async list(q: JournalQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    const qb = this.dataSource
      .getRepository(JournalEntry)
      .createQueryBuilder('e')
      .orderBy('e.entryDate', 'DESC')
      .addOrderBy('e.entryNumber', 'DESC');

    if (q.status) qb.andWhere('e.status = :status', { status: q.status });
    if (q.source) qb.andWhere('e.source = :source', { source: q.source });
    if (q.from) qb.andWhere('e.entryDate >= :from', { from: q.from });
    if (q.to) qb.andWhere('e.entryDate <= :to', { to: q.to });
    if (q.bookingId) qb.andWhere('e.bookingId = :bookingId', { bookingId: q.bookingId });
    if (q.fiscalYearId) qb.andWhere('e.fiscalYearId = :fy', { fy: q.fiscalYearId });
    if (q.search?.trim()) {
      qb.andWhere('(e.entryNumber ILIKE :s OR e.description ILIKE :s OR e.reference ILIKE :s)', {
        s: `%${q.search.trim()}%`,
      });
    }
    if (q.accountId) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM finance_schema.journal_lines jl WHERE jl.journal_entry_id = e.id AND jl.account_id = :accountId)',
        { accountId: q.accountId },
      );
    }
    const [items, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async findOne(id: string): Promise<JournalEntry> {
    return this.loadDetail(this.dataSource.manager, id);
  }

  // ── internals ──────────────────────────────────────────────────────────────

  private async loadDetail(manager: EntityManager, id: string): Promise<JournalEntry> {
    const entry = await manager.findOne(JournalEntry, { where: { id } });
    if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
    entry.lines = await manager.find(JournalLine, {
      where: { journalEntryId: id },
      relations: { account: true },
      order: { lineNumber: 'ASC' },
    });
    return entry;
  }

  private async assertBooking(manager: EntityManager, bookingId?: string | null) {
    if (!bookingId) return;
    const rows = await manager.query(`SELECT 1 FROM "booking_schema"."bookings" WHERE "id" = $1 LIMIT 1`, [bookingId]);
    if (!rows.length) throw new BadRequestException(`Booking ${bookingId} not found`);
  }

  /**
   * Validate lines and convert them to storable rows.
   *  • each line carries exactly one of debit / credit (> 0)
   *  • accounts exist, are active and are not group headings
   *  • when `requireBalanced`, debits must equal credits (in cents)
   * Base-currency amounts are rounded per line, then any 1-cent rounding
   * residue is pushed onto the largest line so base debits == base credits.
   */
  private async prepareLines(
    manager: EntityManager,
    lines: JournalLineDto[],
    rate: number,
    requireBalanced: boolean,
  ) {
    if (!Array.isArray(lines) || lines.length < 2) {
      throw new BadRequestException('A journal entry needs at least two lines');
    }
    const ids = [...new Set(lines.map((l) => l.accountId))];
    const accounts = await manager.createQueryBuilder(Account, 'a').where('a.id IN (:...ids)', { ids }).getMany();
    const byId = new Map<string, Account>(accounts.map((a): [string, Account] => [a.id, a]));

    let debitC = 0;
    let creditC = 0;
    const rows = lines.map((l, i) => {
      const n = i + 1;
      const acc = byId.get(l.accountId);
      if (!acc) throw new BadRequestException(`Line ${n}: account not found`);
      if (acc.isGroup) throw new BadRequestException(`Line ${n}: ${acc.code} ${acc.name} is a heading account and cannot be posted to`);
      if (!acc.isActive) throw new BadRequestException(`Line ${n}: ${acc.code} ${acc.name} is inactive`);

      const d = toCents(l.debit);
      const c = toCents(l.credit);
      if (d < 0 || c < 0) throw new BadRequestException(`Line ${n}: amounts cannot be negative`);
      if ((d > 0) === (c > 0)) {
        throw new BadRequestException(`Line ${n}: enter either a debit or a credit amount (not both, not neither)`);
      }
      debitC += d;
      creditC += c;
      return {
        lineNumber: n,
        accountId: l.accountId,
        description: l.description?.trim() || null,
        debit: fromCents(d),
        credit: fromCents(c),
        baseDebit: fromCents(Math.round(d * rate)),
        baseCredit: fromCents(Math.round(c * rate)),
        bookingId: l.bookingId ?? null,
        costCentreId: l.costCentreId ?? null,
        vendorId: l.vendorId ?? null,
        customerId: l.customerId ?? null,
        partyName: l.partyName?.trim() || null,
      };
    });

    if (requireBalanced) {
      if (debitC !== creditC) {
        throw new BadRequestException(
          `Entry is not balanced: debits ${fromCents(debitC).toFixed(2)} ≠ credits ${fromCents(creditC).toFixed(2)}`,
        );
      }
      if (debitC === 0) throw new BadRequestException('Entry total cannot be zero');
    }

    // Base-currency residue (only when debits == credits in entry currency).
    if (debitC === creditC) {
      const bd = rows.reduce((s, r) => s + toCents(r.baseDebit), 0);
      const bc = rows.reduce((s, r) => s + toCents(r.baseCredit), 0);
      const diff = bd - bc;
      if (diff !== 0) {
        // Add to the smaller side's largest line.
        const side = diff > 0 ? 'baseCredit' : 'baseDebit';
        const target = rows
          .filter((r) => toCents(r[side]) > 0)
          .sort((a, b) => toCents(b[side]) - toCents(a[side]))[0];
        if (target) target[side] = fromCents(toCents(target[side]) + Math.abs(diff));
      }
    }

    return { rows, totalDebit: fromCents(debitC), totalCredit: fromCents(creditC) };
  }
}
