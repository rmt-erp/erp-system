import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AccountingPeriod,
  Currency,
  CurrencyExchangeRate,
  FiscalYear,
  PeriodStatus,
} from '@app/settings';
import { round6 } from '../utils/money.util';

export interface ResolvedPeriod {
  fiscalYearId: string;
  fiscalYearName: string;
  accountingPeriodId: string | null;
}

/**
 * Looks things up in Settings (base currency, exchange rates, fiscal years,
 * accounting periods) so the rest of the finance module never has to know how
 * those tables are laid out.
 */
@Injectable()
export class FinanceContextService {
  constructor(
    @InjectRepository(Currency) private readonly currencyRepo: Repository<Currency>,
    @InjectRepository(CurrencyExchangeRate) private readonly rateRepo: Repository<CurrencyExchangeRate>,
    @InjectRepository(FiscalYear) private readonly fyRepo: Repository<FiscalYear>,
    @InjectRepository(AccountingPeriod) private readonly periodRepo: Repository<AccountingPeriod>,
  ) {}

  /** Company base currency code (Settings → Currency, `isBase`). Falls back to NPR. */
  async getBaseCurrency(): Promise<string> {
    const base = await this.currencyRepo.findOne({ where: { isBase: true } });
    return (base?.code ?? 'NPR').toUpperCase();
  }

  /** Active currencies for pickers. */
  async listCurrencies(): Promise<Array<{ code: string; name: string; isBase: boolean }>> {
    const rows = await this.currencyRepo.find({ where: { isActive: true }, order: { code: 'ASC' } });
    return rows.map((c) => ({ code: c.code.toUpperCase(), name: c.name, isBase: c.isBase }));
  }

  /**
   * Base-currency units per 1 unit of `currency` on `date`.
   * Settings stores `rateToNpr` per fiscal year, so a non-NPR base is handled by
   * dividing by the base currency's own rateToNpr.
   */
  async resolveRate(currency: string, date: string): Promise<number> {
    const code = currency.toUpperCase();
    const base = await this.getBaseCurrency();
    if (code === base) return 1;

    const fy = await this.findFiscalYear(date);
    if (!fy) {
      throw new BadRequestException(
        `No fiscal year covers ${date}, so the ${code} exchange rate cannot be looked up. Enter the rate manually.`,
      );
    }
    const toNpr = await this.rateToNpr(code, fy.id);
    if (toNpr == null) {
      throw new BadRequestException(
        `No ${code} exchange rate is set for fiscal year ${fy.name}. Add it in Settings → Currency or enter the rate manually.`,
      );
    }
    const baseToNpr = base === 'NPR' ? 1 : await this.rateToNpr(base, fy.id);
    if (baseToNpr == null || baseToNpr === 0) {
      throw new BadRequestException(`No ${base} exchange rate is set for fiscal year ${fy.name}.`);
    }
    return round6(toNpr / baseToNpr);
  }

  private async rateToNpr(code: string, fiscalYearId: string): Promise<number | null> {
    if (code === 'NPR') return 1;
    const row = await this.rateRepo
      .createQueryBuilder('r')
      .innerJoin('r.currency', 'c')
      .where('r.fiscalYearId = :fiscalYearId', { fiscalYearId })
      .andWhere('UPPER(c.code) = :code', { code })
      .getOne();
    return row ? Number(row.rateToNpr) : null;
  }

  async findFiscalYear(date: string): Promise<FiscalYear | null> {
    return this.fyRepo
      .createQueryBuilder('fy')
      .where('fy.startDateAd <= :date AND fy.endDateAd >= :date', { date })
      .orderBy('fy.isActive', 'DESC')
      .getOne();
  }

  /**
   * Resolve the fiscal year / accounting period for a posting date and make
   * sure neither is closed. Throws a readable error otherwise.
   */
  async assertPostable(date: string): Promise<ResolvedPeriod> {
    const fy = await this.findFiscalYear(date);
    if (!fy) {
      throw new BadRequestException(
        `No fiscal year covers ${date}. Create one in Settings → Fiscal Year before posting to this date.`,
      );
    }
    if (fy.isClosed) {
      throw new BadRequestException(`Fiscal year ${fy.name} is closed — entries dated ${date} cannot be posted.`);
    }
    const period = await this.periodRepo
      .createQueryBuilder('p')
      .where('p.fiscalYearId = :fy', { fy: fy.id })
      .andWhere('p.startDate <= :date AND p.endDate >= :date', { date })
      .getOne();
    if (period && period.status === PeriodStatus.CLOSED) {
      throw new BadRequestException(`Accounting period "${period.name}" is closed — entries dated ${date} cannot be posted.`);
    }
    return { fiscalYearId: fy.id, fiscalYearName: fy.name, accountingPeriodId: period?.id ?? null };
  }

  /** Fiscal years for filters, newest first. */
  async listFiscalYears() {
    const rows = await this.fyRepo.find({ order: { startDateAd: 'DESC' } });
    return rows.map((f) => ({
      id: f.id,
      name: f.name,
      startDate: toYmd(f.startDateAd),
      endDate: toYmd(f.endDateAd),
      isActive: f.isActive,
      isClosed: f.isClosed,
    }));
  }
}

export function toYmd(d: Date | string): string {
  if (typeof d === 'string') return d.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayYmd(): string {
  return toYmd(new Date());
}
