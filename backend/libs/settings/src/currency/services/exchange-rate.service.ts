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
import { CurrencyFiscalYear } from "../entities/currency-fiscal-year.entity";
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

  async create(
    createExchangeRateDto: CreateExchangeRateDto,
    userId: string,
  ): Promise<ExchangeRate> {
    await this.requireFiscalYear(createExchangeRateDto.fiscalYearId);
    await this.requireCurrency(createExchangeRateDto.currencyId);

    return this.exchangeRateRepository.manager.transaction(async (manager) => {
      await this.ensureCurrencyFiscalYearRecord(
        manager,
        createExchangeRateDto.currencyId,
        createExchangeRateDto.fiscalYearId,
      );

      const existing = await manager.findOne(ExchangeRate, {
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

      const exchangeRate = manager.create(ExchangeRate, {
        ...createExchangeRateDto,
        rateToNpr: Number(createExchangeRateDto.rateToNpr),
        createdBy: userId,
      });

      const saved = await manager.save(exchangeRate);

      const initialLog = manager.create(ExchangeRateChangeLog, {
        exchangeRateId: saved.id,
        fiscalYearId: saved.fiscalYearId,
        currencyId: saved.currencyId,
        previousRate: saved.rateToNpr,
        newRate: saved.rateToNpr,
        reason: "Fiscal year opening rate set.",
        type: "fy_set",
        changedBy: userId,
      });

      await manager.save(initialLog);
      return saved;
    });
  }

  async findAllByFiscalYear(
    fiscalYearId: string,
    currencyId?: string,
  ): Promise<ExchangeRate[]> {
    await this.requireFiscalYear(fiscalYearId);

    const query = this.exchangeRateRepository
      .createQueryBuilder("exchangeRate")
      .innerJoinAndSelect("exchangeRate.currency", "currency")
      .leftJoinAndSelect("exchangeRate.currencyFiscalYear", "currencyFiscalYear")
      .where("exchangeRate.fiscalYearId = :fiscalYearId", { fiscalYearId })
      .andWhere("(currencyFiscalYear.id IS NULL OR currencyFiscalYear.isActive = true)")
      .orderBy("exchangeRate.createdAt", "DESC");

    if (currencyId) {
      query.andWhere("exchangeRate.currencyId = :currencyId", { currencyId });
    }

    return query.getMany();
  }

  async findByFiscalYearAndCurrency(
    fiscalYearId: string,
    currencyId: string,
  ): Promise<ExchangeRate | null> {
    return this.exchangeRateRepository
      .createQueryBuilder("exchangeRate")
      .leftJoinAndSelect("exchangeRate.currencyFiscalYear", "currencyFiscalYear")
      .where("exchangeRate.fiscalYearId = :fiscalYearId", { fiscalYearId })
      .andWhere("exchangeRate.currencyId = :currencyId", { currencyId })
      .andWhere("(currencyFiscalYear.id IS NULL OR currencyFiscalYear.isActive = true)")
      .getOne();
  }

  async findOne(id: string): Promise<ExchangeRate> {
    const exchangeRate = await this.exchangeRateRepository.findOne({
      where: { id },
      relations: { currency: true, currencyFiscalYear: true },
    });
    if (!exchangeRate) {
      throw new NotFoundException(`Exchange rate with ID ${id} not found`);
    }
    return exchangeRate;
  }

  async getCurrentExchangeRate(
    currencyId: string,
    fiscalYearId?: string,
  ): Promise<ExchangeRate | null> {
    await this.requireCurrency(currencyId);

    const targetFiscalYearId = fiscalYearId
      ? (await this.requireFiscalYear(fiscalYearId)).id
      : (
        await this.fiscalYearRepository.findOne({
          where: { isActive: true },
          order: { startDateAd: "DESC" },
        })
      )?.id;

    if (!targetFiscalYearId) {
      return null;
    }

    return this.findByFiscalYearAndCurrency(targetFiscalYearId, currencyId);
  }

  async getExchangeRateHistory(
    currencyId: string,
    fiscalYearId?: string,
  ): Promise<ExchangeRateChangeLog[]> {
    await this.requireCurrency(currencyId);

    const where = fiscalYearId
      ? { currencyId, fiscalYearId }
      : { currencyId };

    return this.changeLogRepository.find({
      where,
      order: { changedAt: "DESC" },
    });
  }

  async updateMidYear(
    id: string,
    updateExchangeRateDto: UpdateExchangeRateDto,
    userId: string,
    isSuperAdmin: boolean,
  ): Promise<ExchangeRate> {
    const exchangeRate = await this.findOne(id);

    if (exchangeRate.currencyFiscalYear && !exchangeRate.currencyFiscalYear.isActive) {
      throw new BadRequestException(
        "Exchange rate cannot be changed because the currency is inactive for this fiscal year.",
      );
    }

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
      await this.ensureCurrencyFiscalYearRecord(
        manager,
        exchangeRate.currencyId,
        exchangeRate.fiscalYearId,
      );

      const logReason =
        reason ||
        (isPlanningFiscalYear
          ? "Planning fiscal year rate set."
          : "Mid-year exchange rate override.");

      const logEntry = manager.create(ExchangeRateChangeLog, {
        exchangeRateId: exchangeRate.id,
        fiscalYearId: exchangeRate.fiscalYearId,
        currencyId: exchangeRate.currencyId,
        previousRate: oldRate,
        newRate: nextRate,
        reason: logReason,
        type: isPlanningFiscalYear ? "fy_set" : "mid_year",
        changedBy: userId,
      });
      await manager.save(logEntry);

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

  private async ensureCurrencyFiscalYearRecord(
    manager: Repository<ExchangeRate>["manager"],
    currencyId: string,
    fiscalYearId: string,
  ): Promise<CurrencyFiscalYear> {
    const existing = await manager.findOne(CurrencyFiscalYear, {
      where: { currencyId, fiscalYearId },
    });

    if (existing) {
      return existing;
    }

    const created = manager.create(CurrencyFiscalYear, {
      currencyId,
      fiscalYearId,
      isActive: true,
    });

    return manager.save(created);
  }
}
