import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { CreateCurrencyDto, UpdateCurrencyDto } from "../dto/currency.dto";
import {
  CurrencySettingResponseDto,
  UpdateCurrencySettingDto,
} from "../dto/currency-setting.dto";
import { Currency } from "../entities/currency.entity";
import { CurrencySetting } from "../entities/currency-setting.entity";
import { ExchangeRate } from "../entities/exchange-rate.entity";
import { CurrencyFiscalYear } from "../entities/currency-fiscal-year.entity";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";
import { ExchangeRateChangeLog } from "../entities/exchange-rate-change-log.entity";
import { User } from "@app/auth";

@Injectable()
export class CurrencyService {
  constructor(
    @InjectRepository(Currency)
    private readonly currencyRepository: Repository<Currency>,
    @InjectRepository(CurrencySetting)
    private readonly currencySettingRepository: Repository<CurrencySetting>,
    @InjectRepository(CurrencyFiscalYear)
    private readonly currencyFiscalYearRepository: Repository<CurrencyFiscalYear>,
    @InjectRepository(ExchangeRate)
    private readonly exchangeRateRepository: Repository<ExchangeRate>,
    @InjectRepository(FiscalYear)
    private readonly fiscalYearRepository: Repository<FiscalYear>,
    @InjectRepository(ExchangeRateChangeLog)
    private readonly changeLogRepository: Repository<ExchangeRateChangeLog>,
  ) { }

  async create(createCurrencyDto: CreateCurrencyDto): Promise<Currency> {
    const payload = this.normalizeCurrencyDto(createCurrencyDto);

    await this.ensureUniqueCode(payload.code);

    const currencyCount = await this.currencyRepository.count();
    const isBase = payload.isBase ?? currencyCount === 0;

    return this.currencyRepository.manager.transaction(async (manager) => {
      if (isBase) {
        await manager
          .createQueryBuilder()
          .update(Currency)
          .set({ isBase: false })
          .execute();
      }

      const currency = manager.create(Currency, {
        ...payload,
        isBase,
      });

      const savedCurrency = await manager.save(currency);

      if (payload.fiscalYearId) {
        const existingCurrencyFiscalYear = await manager.findOne(CurrencyFiscalYear, {
          where: {
            currencyId: savedCurrency.id,
            fiscalYearId: payload.fiscalYearId,
          },
        });

        if (!existingCurrencyFiscalYear) {
          const currencyFiscalYear = manager.create(CurrencyFiscalYear, {
            currencyId: savedCurrency.id,
            fiscalYearId: payload.fiscalYearId,
            isActive: true,
          });
          await manager.save(currencyFiscalYear);
        }
      }

      if (isBase) {
        await this.upsertBaseCurrencySetting(manager, savedCurrency.id);
      }

      return savedCurrency;
    });
  }

  async findAll(): Promise<Currency[]> {
    return this.currencyRepository.find({
      order: { isBase: "DESC", code: "ASC" },
    });
  }

  async getSettings(): Promise<CurrencySettingResponseDto> {
    const settings = await this.getOrCreateSettings();
    return this.toCurrencySettingResponse(settings);
  }

  async updateSettings(
    dto: UpdateCurrencySettingDto,
  ): Promise<CurrencySettingResponseDto> {
    const settings = await this.getOrCreateSettings();

    if (dto.baseCurrencyId) {
      const baseCurrency = await this.currencyRepository.findOne({
        where: { id: dto.baseCurrencyId },
      });

      if (!baseCurrency) {
        throw new NotFoundException("Base currency not found");
      }

      settings.baseCurrencyId = dto.baseCurrencyId;
    }

    Object.assign(settings, dto);

    const saved = await this.currencySettingRepository.save(settings);
    return this.toCurrencySettingResponse(saved);
  }

  async findOne(id: string): Promise<Currency> {
    const currency = await this.currencyRepository.findOne({ where: { id } });
    if (!currency) {
      throw new NotFoundException(`Currency with ID ${id} not found`);
    }
    return currency;
  }

  async update(
    id: string,
    updateCurrencyDto: UpdateCurrencyDto,
  ): Promise<Currency> {
    const currency = await this.findOne(id);
    const payload = this.normalizeCurrencyDto(updateCurrencyDto);

    if (payload.code && payload.code !== currency.code) {
      await this.ensureUniqueCode(payload.code, id);
    }

    if (currency.isBase && payload.isActive === false) {
      throw new BadRequestException("Base currency cannot be deactivated.");
    }

    if (currency.isBase && payload.isBase === false) {
      throw new BadRequestException(
        "Assign another base currency before unsetting the current base currency.",
      );
    }

    return this.currencyRepository.manager.transaction(async (manager) => {
      if (payload.isBase) {
        await manager
          .createQueryBuilder()
          .update(Currency)
          .set({ isBase: false })
          .execute();
      }

      Object.assign(currency, {
        ...payload,
      });

      const savedCurrency = await manager.save(currency);

      if (payload.isBase === true) {
        await this.upsertBaseCurrencySetting(manager, savedCurrency.id);
      }

      return savedCurrency;
    });
  }

  async remove(id: string): Promise<void> {
    const currency = await this.findOne(id);
    if (currency.isBase) {
      throw new BadRequestException("Cannot delete the base currency.");
    }

    const rateCount = await this.exchangeRateRepository.count({
      where: { currencyId: id },
    });

    if (rateCount > 0) {
      throw new BadRequestException(
        "Cannot delete a currency that already has exchange rates.",
      );
    }

    await this.currencyRepository.remove(currency);
  }

  async setActiveStatus(id: string, isActive: boolean): Promise<Currency> {
    const currency = await this.findOne(id);
    if (currency.isBase && !isActive) {
      throw new BadRequestException("Cannot deactivate base currency (NPR).");
    }

    currency.isActive = isActive;
    return this.currencyRepository.save(currency);
  }

  async findAllByFiscalYear(fiscalYearId?: string) {
    const targetFy = fiscalYearId
      ? await this.requireFiscalYear(fiscalYearId)
      : await this.fiscalYearRepository.findOne({
        where: { isActive: true },
        order: { startDateAd: "DESC" },
      });

    const currencies = await this.findAll();

    if (!targetFy) {
      return currencies.map((currency) => ({
        ...currency,
        fiscalYearId: null,
        fiscalYearName: null,
        currentRateToNpr: null,
        exchangeRateId: null,
        rateEntryCount: 0,
        percentChangeVsPreviousFy: null,
        history: [],
      }));
    }

    const fiscalYearCurrencyConfigs = await this.currencyFiscalYearRepository.find({
      where: { fiscalYearId: targetFy.id },
    });

    const currencyFiscalYearStatus = new Map(
      fiscalYearCurrencyConfigs.map((item) => [item.currencyId, item.isActive]),
    );

    const previousFy = await this.fiscalYearRepository
      .createQueryBuilder("fy")
      .where("fy.startDateAd < :start", { start: targetFy.startDateAd })
      .orderBy("fy.startDateAd", "DESC")
      .getOne();

    const [rates, previousRates, rawHistory] = await Promise.all([
      this.exchangeRateRepository.find({
        where: { fiscalYearId: targetFy.id },
      }),
      previousFy
        ? this.exchangeRateRepository.find({
          where: { fiscalYearId: previousFy.id },
        })
        : Promise.resolve([]),
      this.getCurrencyHistoryRows(targetFy.id),
    ]);

    const rateByCurrencyId = new Map(
      rates.map((rate) => [rate.currencyId, rate]),
    );
    const previousRateByCurrencyId = new Map(
      previousRates.map((rate) => [rate.currencyId, rate]),
    );

    const historyByCurrencyId = new Map<string, typeof rawHistory>();
    for (const row of rawHistory) {
      const current = historyByCurrencyId.get(row.currencyId) ?? [];
      current.push(row);
      historyByCurrencyId.set(row.currencyId, current);
    }

    return currencies.map((currency) => {
      const currentRate = rateByCurrencyId.get(currency.id);
      const prevRate = previousRateByCurrencyId.get(currency.id);
      const history = historyByCurrencyId.get(currency.id) ?? [];
      const fiscalYearIsActive = currencyFiscalYearStatus.get(currency.id);

      const percentChangeVsPreviousFy =
        currentRate && prevRate && Number(prevRate.rateToNpr) > 0
          ? ((Number(currentRate.rateToNpr) - Number(prevRate.rateToNpr)) /
            Number(prevRate.rateToNpr)) *
          100
          : null;

      return {
        ...currency,
        isActive: fiscalYearIsActive ?? true,
        fiscalYearId: targetFy.id,
        fiscalYearName: targetFy.name,
        exchangeRateId: currentRate?.id ?? null,
        currentRateToNpr: currentRate ? Number(currentRate.rateToNpr) : null,
        rateEntryCount: history.length,
        percentChangeVsPreviousFy,
        history,
      };
    });
  }

  async getRateLog(currencyId: string, fiscalYearId?: string) {
    await this.findOne(currencyId);
    const targetFy = fiscalYearId
      ? await this.requireFiscalYear(fiscalYearId)
      : await this.fiscalYearRepository.findOne({
        where: { isActive: true },
        order: { startDateAd: "DESC" },
      });

    if (!targetFy) {
      return [];
    }

    return this.getCurrencyHistoryRows(targetFy.id, currencyId);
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

  private async getCurrencyHistoryRows(
    fiscalYearId: string,
    currencyId?: string,
  ) {
    const query = this.changeLogRepository
      .createQueryBuilder("log")
      .leftJoin(User, "u", "u.id = log.changed_by")
      .leftJoin(FiscalYear, "fy", "fy.id = log.fiscal_year_id")
      .where("log.fiscal_year_id = :fiscalYearId", { fiscalYearId })
      .select([
        'log.id AS "id"',
        'log.currency_id AS "currencyId"',
        'log.exchange_rate_id AS "exchangeRateId"',
        'log.previous_rate AS "previousRate"',
        'log.new_rate AS "newRate"',
        'log.reason AS "reason"',
        'log.type AS "type"',
        'log.changed_at AS "changedAt"',
        'log.changed_by AS "changedBy"',
        'fy.name AS "fiscalYearName"',
        "CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')) AS \"changedByName\"",
      ])
      .orderBy("log.changed_at", "DESC");

    if (currencyId) {
      query.andWhere("log.currency_id = :currencyId", { currencyId });
    }

    const rows = await query.getRawMany<{
      id: string;
      currencyId: string;
      exchangeRateId: string;
      previousRate: string;
      newRate: string;
      reason: string;
      type?: "fy_set" | "mid_year";
      changedAt: string;
      changedBy: string;
      fiscalYearName?: string;
      changedByName?: string;
    }>();

    return rows.map((row) => ({
      id: row.id,
      currencyId: String(
        (row as Record<string, unknown>).currencyId ??
        (row as Record<string, unknown>).currencyid ??
        "",
      ),
      exchangeRateId: String(
        (row as Record<string, unknown>).exchangeRateId ??
        (row as Record<string, unknown>).exchangerateid ??
        "",
      ),
      previousRate: Number(
        (row as Record<string, unknown>).previousRate ??
        (row as Record<string, unknown>).previousrate,
      ),
      newRate: Number(
        (row as Record<string, unknown>).newRate ??
        (row as Record<string, unknown>).newrate,
      ),
      reason: String((row as Record<string, unknown>).reason ?? ""),
      type:
        (row.type as "fy_set" | "mid_year" | undefined) ??
        (Number(
          (row as Record<string, unknown>).previousRate ??
          (row as Record<string, unknown>).previousrate,
        ) ===
          Number(
            (row as Record<string, unknown>).newRate ??
            (row as Record<string, unknown>).newrate,
          )
          ? "fy_set"
          : "mid_year"),
      changedAt: String(
        (row as Record<string, unknown>).changedAt ??
        (row as Record<string, unknown>).changedat ??
        "",
      ),
      changedBy: String(
        (row as Record<string, unknown>).changedBy ??
        (row as Record<string, unknown>).changedby ??
        "",
      ),
      changedByName: row.changedByName?.trim() || undefined,
      fiscalYearName: row.fiscalYearName,
      transactionUsageCount: 0,
    }));
  }

  private async getOrCreateSettings(): Promise<CurrencySetting> {
    const existingRows = await this.currencySettingRepository.find({
      relations: { baseCurrency: true },
      order: { createdAt: "ASC" },
      take: 1,
    });

    const existing = existingRows[0];

    if (existing) {
      return existing;
    }

    const baseCurrency = await this.currencyRepository.findOne({
      where: { isBase: true },
      order: { createdAt: "ASC" },
    });

    const created = this.currencySettingRepository.create({
      perBudgetRateFreeze: true,
      invoiceDisplayCurrency: "per_customer_m2",
      baseCurrencyId: baseCurrency?.id ?? null,
    });

    return this.currencySettingRepository.save(created);
  }

  private toCurrencySettingResponse(
    settings: CurrencySetting,
  ): CurrencySettingResponseDto {
    return {
      id: settings.id,
      perBudgetRateFreeze: settings.perBudgetRateFreeze,
      invoiceDisplayCurrency: settings.invoiceDisplayCurrency,
      baseCurrencyId: settings.baseCurrencyId ?? null,
      baseCurrencyCode: settings.baseCurrency?.code,
      createdAt: settings.createdAt,
      updatedAt: settings.updatedAt,
    };
  }

  private async upsertBaseCurrencySetting(
    manager: Repository<Currency>["manager"],
    currencyId: string,
  ): Promise<void> {
    const existingRows = await manager.find(CurrencySetting, {
      order: { createdAt: "ASC" },
      take: 1,
    });

    const existing = existingRows[0];

    if (existing) {
      existing.baseCurrencyId = currencyId;
      await manager.save(existing);
      return;
    }

    const created = manager.create(CurrencySetting, {
      perBudgetRateFreeze: true,
      invoiceDisplayCurrency: "per_customer_m2",
      baseCurrencyId: currencyId,
    });
    await manager.save(created);
  }

  private normalizeCurrencyDto<T extends Partial<CreateCurrencyDto>>(
    dto: T,
  ): T {
    return {
      ...dto,
      ...(typeof dto.name === "string" ? { name: dto.name.trim() } : {}),
      ...(typeof dto.code === "string"
        ? { code: dto.code.trim().toUpperCase() }
        : {}),
    };
  }

  private async ensureUniqueCode(
    code: string,
    excludeId?: string,
  ): Promise<void> {
    const query = this.currencyRepository
      .createQueryBuilder("currency")
      .where("UPPER(currency.code) = :code", { code });

    if (excludeId) {
      query.andWhere("currency.id != :excludeId", { excludeId });
    }

    const existing = await query.getOne();
    if (existing) {
      throw new ConflictException(`Currency with code ${code} already exists.`);
    }
  }
}
