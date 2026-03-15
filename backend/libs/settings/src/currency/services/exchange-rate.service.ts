import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";
import {
  CreateExchangeRateDto,
  UpdateExchangeRateDto,
} from "../dto/exchange-rate.dto";
import { Currency } from "../entities/currency.entity";
import { ExchangeRate } from "../entities/exchange-rate.entity";
import { ExchangeRateChangeLog } from "../entities/exchange-rate-change-log.entity";

@Injectable()
export class ExchangeRateService {
  constructor(
    @InjectRepository(ExchangeRate)
    private readonly exchangeRateRepository: Repository<ExchangeRate>,
    @InjectRepository(ExchangeRateChangeLog)
    private readonly changeLogRepository: Repository<ExchangeRateChangeLog>,
    @InjectRepository(FiscalYear)
    private readonly fiscalYearRepository: Repository<FiscalYear>,
    @InjectRepository(Currency)
    private readonly currencyRepository: Repository<Currency>,
  ) { }

  async create(createExchangeRateDto: CreateExchangeRateDto, userId: string): Promise<ExchangeRate> {
    await this.requireFiscalYear(createExchangeRateDto.fiscalYearId);
    await this.requireCurrency(createExchangeRateDto.currencyId);

    const existing = await this.exchangeRateRepository.findOne({
      where: {
        fiscalYearId: createExchangeRateDto.fiscalYearId,
        currencyId: createExchangeRateDto.currencyId,
      },
    });

    if (existing) {
      throw new BadRequestException(
        "Exchange rate already exists for this fiscal year and currency. Please update it instead.",
      );
    }

    const exchangeRate = this.exchangeRateRepository.create({
      ...createExchangeRateDto,
      rateToNpr: Number(createExchangeRateDto.rateToNpr),
      createdBy: userId,
    });

    const saved = await this.exchangeRateRepository.save(exchangeRate);

    const initialLog = this.changeLogRepository.create({
      exchangeRateId: saved.id,
      fiscalYearId: saved.fiscalYearId,
      currencyId: saved.currencyId,
      previousRate: saved.rateToNpr,
      newRate: saved.rateToNpr,
      reason: "Fiscal year opening rate set.",
      type: "fy_set",
      changedBy: userId,
    });

    await this.changeLogRepository.save(initialLog);

    return saved;
  }

  async findAllByFiscalYear(fiscalYearId: string): Promise<ExchangeRate[]> {
    await this.requireFiscalYear(fiscalYearId);

    return this.exchangeRateRepository.find({
      where: { fiscalYearId },
      order: { createdAt: "DESC" },
    });
  }

  async findByFiscalYearAndCurrency(
    fiscalYearId: string,
    currencyId: string,
  ): Promise<ExchangeRate | null> {
    return this.exchangeRateRepository.findOne({
      where: { fiscalYearId, currencyId },
    });
  }

  async findOne(id: string): Promise<ExchangeRate> {
    const exchangeRate = await this.exchangeRateRepository.findOne({ where: { id } });
    if (!exchangeRate) {
      throw new NotFoundException(`Exchange rate with ID ${id} not found`);
    }
    return exchangeRate;
  }

  async updateMidYear(
    id: string,
    updateExchangeRateDto: UpdateExchangeRateDto,
    userId: string,
    isSuperAdmin: boolean,
  ): Promise<ExchangeRate> {
    const exchangeRate = await this.findOne(id);
    const fiscalYear = await this.requireFiscalYear(exchangeRate.fiscalYearId);
    const isPlanningFiscalYear = !fiscalYear.isActive && !fiscalYear.isClosed;
    const isActiveFiscalYear = fiscalYear.isActive && !fiscalYear.isClosed;

    const reason = updateExchangeRateDto.reason?.trim();
    if (isActiveFiscalYear && !reason) {
      throw new BadRequestException(
        "A reason is required to change an exchange rate.",
      );
    }

    const now = new Date();
    const isMidYear = now > new Date(fiscalYear.startDateAd);

    if (isMidYear && !isSuperAdmin) {
      throw new UnauthorizedException(
        "Exchange rates are locked for this fiscal year. Only a Super Admin can modify them mid-year.",
      );
    }

    const oldRate = Number(exchangeRate.rateToNpr);
    const nextRate = Number(updateExchangeRateDto.rateToNpr);

    if (Number(oldRate) === nextRate) {
      throw new BadRequestException("New exchange rate must differ from the current rate.");
    }

    return this.exchangeRateRepository.manager.transaction(async (manager) => {
      const logReason =
        reason ||
        (isPlanningFiscalYear
          ? "Planning fiscal year rate set."
          : "Mid-year exchange rate override.");

      if (isPlanningFiscalYear) {
        const existingPlanningLog = await manager.findOne(ExchangeRateChangeLog, {
          where: {
            exchangeRateId: exchangeRate.id,
            fiscalYearId: exchangeRate.fiscalYearId,
            currencyId: exchangeRate.currencyId,
            type: "fy_set",
          },
          order: { changedAt: "DESC" },
        });

        const planningLog = existingPlanningLog
          ? manager.merge(ExchangeRateChangeLog, existingPlanningLog, {
            previousRate: nextRate,
            newRate: nextRate,
            reason: logReason,
            changedBy: userId,
            changedAt: new Date(),
          })
          : manager.create(ExchangeRateChangeLog, {
            exchangeRateId: exchangeRate.id,
            fiscalYearId: exchangeRate.fiscalYearId,
            currencyId: exchangeRate.currencyId,
            previousRate: nextRate,
            newRate: nextRate,
            reason: logReason,
            type: "fy_set",
            changedBy: userId,
            changedAt: new Date(),
          });

        await manager.save(planningLog);
      } else {
        const logEntry = manager.create(ExchangeRateChangeLog, {
          exchangeRateId: exchangeRate.id,
          fiscalYearId: exchangeRate.fiscalYearId,
          currencyId: exchangeRate.currencyId,
          previousRate: oldRate,
          newRate: nextRate,
          reason: logReason,
          type: "mid_year",
          changedBy: userId,
        });
        await manager.save(logEntry);
      }

      exchangeRate.rateToNpr = nextRate;
      exchangeRate.updatedBy = userId;
      return manager.save(exchangeRate);
    });
  }

  async remove(id: string): Promise<void> {
    const exchangeRate = await this.findOne(id);

    await this.exchangeRateRepository.manager.transaction(async (manager) => {
      await manager.delete(ExchangeRateChangeLog, { exchangeRateId: id });
      await manager.remove(ExchangeRate, exchangeRate);
    });
  }

  private async requireFiscalYear(fiscalYearId: string): Promise<FiscalYear> {
    const fiscalYear = await this.fiscalYearRepository.findOne({
      where: { id: fiscalYearId },
    });

    if (!fiscalYear) {
      throw new NotFoundException("Fiscal year not found");
    }

    return fiscalYear;
  }

  private async requireCurrency(currencyId: string): Promise<Currency> {
    const currency = await this.currencyRepository.findOne({
      where: { id: currencyId },
    });

    if (!currency) {
      throw new NotFoundException("Currency not found");
    }

    if (!currency.isActive) {
      throw new BadRequestException(
        "Exchange rates can only be created for active currencies.",
      );
    }

    return currency;
  }
}
