import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, LessThanOrEqual, MoreThanOrEqual } from "typeorm";
import {
  AccountingPeriod,
  PeriodStatus,
} from "../entities/accounting-period.entity";
import { FiscalYear } from "../entities/fiscal-year.entity";

@Injectable()
export class AccountingPeriodService {
  constructor(
    @InjectRepository(AccountingPeriod)
    private repo: Repository<AccountingPeriod>,
    @InjectRepository(FiscalYear)
    private fyRepo: Repository<FiscalYear>,
  ) {}

  async generatePeriodsForFiscalYear(fiscalYearId: string) {
    const fy = await this.fyRepo.findOne({ where: { id: fiscalYearId } });
    if (!fy) throw new NotFoundException("Fiscal year not found");

    const periods = [];
    const start = new Date(fy.startDateAd);
    const end = new Date(fy.endDateAd);

    let current = new Date(start);
    while (current < end) {
      const monthStart = new Date(current.getFullYear(), current.getMonth(), 1);
      const monthEnd = new Date(
        current.getFullYear(),
        current.getMonth() + 1,
        0,
      );

      // Clip to FY boundaries
      const periodStart = monthStart < start ? start : monthStart;
      const periodEnd = monthEnd > end ? end : monthEnd;

      const name = monthStart.toLocaleString("default", {
        month: "short",
        year: "numeric",
      });

      periods.push(
        this.repo.create({
          fiscalYearId,
          name,
          startDate: periodStart,
          endDate: periodEnd,
          status: PeriodStatus.OPEN,
        }),
      );

      current.setMonth(current.getMonth() + 1);
    }

    return await this.repo.save(periods);
  }

  async closePeriod(id: string, closedBy: string) {
    const period = await this.repo.findOne({ where: { id } });
    if (!period) throw new NotFoundException("Period not found");

    period.status = PeriodStatus.CLOSED;
    period.closedAt = new Date();
    period.closedBy = closedBy;

    return await this.repo.save(period);
  }

  async reopenPeriod(id: string) {
    const period = await this.repo.findOne({ where: { id } });
    if (!period) throw new NotFoundException("Period not found");

    period.status = PeriodStatus.OPEN;
    period.closedAt = null;
    period.closedBy = null;

    return await this.repo.save(period);
  }

  async getPeriodsByFiscalYear(fiscalYearId: string) {
    return await this.repo.find({
      where: { fiscalYearId },
      order: { startDate: "ASC" },
    });
  }

  async validateTransactionPeriod(fiscalYearId: string, date: Date) {
    const period = await this.repo.findOne({
      where: {
        fiscalYearId,
        startDate: LessThanOrEqual(date),
        endDate: MoreThanOrEqual(date),
      },
    });

    if (!period) {
      throw new BadRequestException(
        "Date is outside of any defined accounting period for this fiscal year",
      );
    }

    if (period.status === PeriodStatus.CLOSED) {
      throw new BadRequestException(
        `Accounting period ${period.name} is closed`,
      );
    }

    return true;
  }
}
