import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../entities/account.entity';
import { JournalLine } from '../entities/journal-line.entity';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  NORMAL_BALANCE,
  type AccountType,
  type SystemAccountKey,
} from '../constants/finance.constants';
import { AccountQueryDto, CreateAccountDto, UpdateAccountDto } from '../dto/account.dto';
import { fromCents, toCents } from '../utils/money.util';
import { todayYmd } from './finance-context.service';

export interface AccountView extends Account {
  /** Own ledger balance in base currency, signed so a "normal" balance is positive. */
  balance?: number;
  /** Own balance plus all descendants (what a group heading shows). */
  rollupBalance?: number;
}

@Injectable()
export class AccountsService implements OnModuleInit {
  private readonly logger = new Logger(AccountsService.name);
  /** Shared by concurrent first requests so the default chart is only ever seeded once. */
  private chartCheck: Promise<void> | null = null;

  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(JournalLine) private readonly lines: Repository<JournalLine>,
  ) {}

  /** Seed the default chart the first time the module boots on an empty chart. */
  async onModuleInit() {
    try {
      if ((await this.accounts.count()) === 0) {
        const r = await this.seedDefaults();
        this.logger.log(`Seeded default chart of accounts (${r.created} accounts)`);
      }
    } catch (err) {
      // Typically "relation does not exist" before the migration has run.
      this.logger.warn(`Skipped default chart seeding: ${(err as Error).message}`);
    }
  }

  /**
   * The chart can never legitimately be empty (system accounts cannot be deleted), so an
   * empty table means seeding was skipped at boot — typically because the app started
   * before the finance migration had run. Heal that the first time the chart is read, so
   * the Chart of Accounts page always lists every account instead of coming up blank.
   * Runs once per process; any failure is logged and the normal query reports the real error.
   */
  private ensureChart(): Promise<void> {
    if (!this.chartCheck) {
      const check = (async (): Promise<boolean> => {
        try {
          if ((await this.accounts.count()) === 0) {
            const r = await this.seedDefaults();
            this.logger.log(`Chart of accounts was empty — seeded ${r.created} default accounts`);
          }
          return true;
        } catch (err) {
          this.logger.warn(`Could not verify / seed the chart of accounts: ${(err as Error).message}`);
          return false;
        }
      })();
      // Assigned first, reset afterwards (a microtask later) — so a failed check is retried on the next read.
      this.chartCheck = check.then((ok) => {
        if (!ok) this.chartCheck = null;
      });
    }
    return this.chartCheck;
  }

  /** Idempotent — matches by code, so running it twice (or on a partial chart) is safe. */
  async seedDefaults(): Promise<{ created: number; skipped: number }> {
    const byCode = new Map<string, Account>();
    for (const a of await this.accounts.find()) byCode.set(a.code, a);

    let created = 0;
    let skipped = 0;
    // Parents come before children in the seed list, so one pass is enough.
    for (const seed of DEFAULT_CHART_OF_ACCOUNTS) {
      if (byCode.has(seed.code)) {
        skipped++;
        continue;
      }
      const parent = seed.parent ? byCode.get(seed.parent) : null;
      // Don't steal a system key already used by a renumbered account.
      let systemKey: string | null = seed.systemKey ?? null;
      if (systemKey && (await this.accounts.exist({ where: { systemKey } }))) systemKey = null;

      const row = await this.accounts.save(
        this.accounts.create({
          code: seed.code,
          name: seed.name,
          type: seed.type,
          subType: seed.subType,
          parentId: parent?.id ?? null,
          isGroup: !!seed.isGroup,
          isActive: true,
          isSystem: !!systemKey,
          systemKey,
          description: seed.description ?? null,
        }),
      );
      byCode.set(row.code, row);
      created++;
    }
    return { created, skipped };
  }

  async list(q: AccountQueryDto): Promise<AccountView[]> {
    await this.ensureChart();
    const qb = this.accounts.createQueryBuilder('a').orderBy('a.code', 'ASC');
    if (!q.includeInactive) qb.andWhere('a.isActive = true');
    if (q.type) qb.andWhere('a.type = :type', { type: q.type });
    if (q.postableOnly) qb.andWhere('a.isGroup = false');
    if (q.search?.trim()) {
      qb.andWhere('(a.code ILIKE :s OR a.name ILIKE :s)', { s: `%${q.search.trim()}%` });
    }
    const rows: AccountView[] = await qb.getMany();
    if (q.withBalances) await this.attachBalances(rows, q.asOf ?? todayYmd());
    return rows;
  }

  async findOne(id: string): Promise<Account> {
    const row = await this.accounts.findOne({ where: { id } });
    if (!row) throw new NotFoundException(`Account ${id} not found`);
    return row;
  }

  async findBySystemKey(key: SystemAccountKey): Promise<Account> {
    const row = await this.accounts.findOne({ where: { systemKey: key } });
    if (!row) {
      throw new BadRequestException(
        `System account "${key}" is missing from the chart of accounts. Restore it before posting.`,
      );
    }
    return row;
  }

  async create(dto: CreateAccountDto): Promise<Account> {
    const code = dto.code.trim();
    if (await this.accounts.exist({ where: { code } })) {
      throw new ConflictException(`Account code ${code} already exists`);
    }
    if (dto.parentId) await this.assertValidParent(dto.parentId, dto.type);
    return this.accounts.save(
      this.accounts.create({
        code,
        name: dto.name.trim(),
        type: dto.type,
        subType: dto.subType ?? null,
        parentId: dto.parentId ?? null,
        isGroup: !!dto.isGroup,
        currency: dto.currency ? dto.currency.toUpperCase() : null,
        description: dto.description ?? null,
        isActive: true,
        isSystem: false,
        systemKey: null,
      }),
    );
  }

  async update(id: string, dto: UpdateAccountDto): Promise<Account> {
    const row = await this.findOne(id);
    const used = await this.hasPostings(id);

    if (row.isSystem) {
      if (dto.type && dto.type !== row.type) throw new BadRequestException('A system account cannot change type');
      if (dto.isActive === false) throw new BadRequestException('A system account cannot be deactivated');
      if (dto.isGroup === true) throw new BadRequestException('A system account cannot become a group');
    }
    if (used && dto.type && dto.type !== row.type) {
      throw new BadRequestException('Account type cannot change once journal lines are posted to it');
    }
    if (used && dto.isGroup === true) {
      throw new BadRequestException('An account with postings cannot become a group heading');
    }
    if (dto.isGroup === false && (await this.accounts.count({ where: { parentId: id } })) > 0) {
      throw new BadRequestException('An account with child accounts must remain a group heading');
    }
    if (dto.code && dto.code.trim() !== row.code) {
      if (await this.accounts.exist({ where: { code: dto.code.trim() } })) {
        throw new ConflictException(`Account code ${dto.code} already exists`);
      }
      row.code = dto.code.trim();
    }
    if (dto.parentId !== undefined) {
      if (dto.parentId === id) throw new BadRequestException('An account cannot be its own parent');
      if (dto.parentId) {
        await this.assertValidParent(dto.parentId, dto.type ?? row.type);
        await this.assertNotDescendant(id, dto.parentId);
      }
      row.parentId = dto.parentId ?? null;
    }
    if (dto.name !== undefined) row.name = dto.name.trim();
    if (dto.type !== undefined) row.type = dto.type;
    if (dto.subType !== undefined) row.subType = dto.subType ?? null;
    if (dto.isGroup !== undefined) row.isGroup = dto.isGroup;
    if (dto.isActive !== undefined) row.isActive = dto.isActive;
    if (dto.currency !== undefined) row.currency = dto.currency ? dto.currency.toUpperCase() : null;
    if (dto.description !== undefined) row.description = dto.description ?? null;
    // `parent` relation may be loaded; make sure TypeORM uses the id column.
    delete (row as Partial<Account>).parent;
    return this.accounts.save(row);
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const row = await this.findOne(id);
    if (row.isSystem) throw new BadRequestException('A system account cannot be deleted');
    if ((await this.accounts.count({ where: { parentId: id } })) > 0) {
      throw new BadRequestException('Delete or move the child accounts first');
    }
    if (await this.hasPostings(id)) {
      throw new BadRequestException('This account has journal lines — deactivate it instead of deleting');
    }
    await this.accounts.delete(id);
    return { deleted: true };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private hasPostings(accountId: string): Promise<boolean> {
    return this.lines.exist({ where: { accountId } });
  }

  private async assertValidParent(parentId: string, childType: AccountType) {
    const parent = await this.accounts.findOne({ where: { id: parentId } });
    if (!parent) throw new BadRequestException('Parent account not found');
    if (!parent.isGroup) throw new BadRequestException('Parent must be a group (heading) account');
    if (parent.type !== childType) {
      throw new BadRequestException(`Parent is a ${parent.type} account — child must be the same type`);
    }
  }

  private async assertNotDescendant(id: string, newParentId: string) {
    const all = await this.accounts.find({ select: ['id', 'parentId'] });
    const parentOf = new Map<string, string | null>(all.map((a): [string, string | null] => [a.id, a.parentId]));
    let cur: string | null | undefined = newParentId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      if (cur === id) throw new BadRequestException('That would make the account its own ancestor');
      seen.add(cur);
      cur = parentOf.get(cur);
    }
  }

  /** Attach own + roll-up balances (base currency, posted/reversed entries up to `asOf`). */
  private async attachBalances(rows: AccountView[], asOf: string) {
    const raw: Array<{ accountId: string; debit: string; credit: string }> = await this.lines
      .createQueryBuilder('l')
      .innerJoin('l.journalEntry', 'e')
      .select('l.accountId', 'accountId')
      .addSelect('COALESCE(SUM(l.baseDebit),0)', 'debit')
      .addSelect('COALESCE(SUM(l.baseCredit),0)', 'credit')
      .where("e.status IN ('posted','reversed')")
      .andWhere('e.entryDate <= :asOf', { asOf })
      .groupBy('l.accountId')
      .getRawMany();

    // Roll-ups must see the WHOLE chart, even when the listing is filtered.
    const all = await this.accounts.find({ select: ['id', 'parentId', 'type'] });
    const typeOf = new Map<string, AccountType>(all.map((a): [string, AccountType] => [a.id, a.type]));
    const own = new Map<string, number>(); // cents, signed by normal balance
    for (const r of raw) {
      const type = typeOf.get(r.accountId);
      if (!type) continue;
      const net = toCents(r.debit) - toCents(r.credit);
      own.set(r.accountId, NORMAL_BALANCE[type] === 'debit' ? net : -net);
    }

    const children = new Map<string, string[]>();
    for (const a of all) {
      if (a.parentId) children.set(a.parentId, [...(children.get(a.parentId) ?? []), a.id]);
    }
    const memo = new Map<string, number>();
    const roll = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      memo.set(id, 0); // cycle guard
      const total = (own.get(id) ?? 0) + (children.get(id) ?? []).reduce((sum, c) => sum + roll(c), 0);
      memo.set(id, total);
      return total;
    };
    for (const r of rows) {
      r.balance = fromCents(own.get(r.id) ?? 0);
      r.rollupBalance = fromCents(roll(r.id));
    }
  }
}