import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import {
  ExchangeRateChangeLogFilterDto,
  ExchangeRateChangeLogResponseDto,
} from "../dto/exchange-rate-change-log.dto";
import { ExchangeRateChangeLog } from "../entities/exchange-rate-change-log.entity";
import { ExchangeRate } from "../entities/exchange-rate.entity";
import { User } from "@app/auth";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";

@Injectable()
export class ExchangeRateChangeLogService {
  constructor(
    @InjectRepository(ExchangeRateChangeLog)
    private readonly changeLogRepository: Repository<ExchangeRateChangeLog>,
    @InjectRepository(ExchangeRate)
    private readonly exchangeRateRepository: Repository<ExchangeRate>,
  ) { }

  async findAll(
    filters: ExchangeRateChangeLogFilterDto = {},
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    if (filters.exchangeRateId) {
      await this.requireExchangeRate(filters.exchangeRateId);
    }

    const query = this.changeLogRepository
      .createQueryBuilder("log")
      .leftJoin(User, "u", "u.id = log.changed_by")
      .leftJoin(FiscalYear, "fy", "fy.id = log.fiscal_year_id")
      .select([
        'log.id AS "id"',
        'log.exchange_rate_id AS "exchangeRateId"',
        'log.fiscal_year_id AS "fiscalYearId"',
        'fy.name AS "fiscalYearName"',
        'log.currency_id AS "currencyId"',
        'log.previous_rate AS "previousRate"',
        'log.new_rate AS "newRate"',
        'log.reason AS "reason"',
        'log.type AS "type"',
        'log.changed_by AS "changedBy"',
        'CONCAT(COALESCE(u.first_name, \'\'), \' \', COALESCE(u.last_name, \'\')) AS "changedByName"',
        'log.changed_at AS "changedAt"',
      ]);

    if (filters.exchangeRateId) {
      query.andWhere("log.exchange_rate_id = :exchangeRateId", {
        exchangeRateId: filters.exchangeRateId,
      });
    }

    if (filters.fiscalYearId) {
      query.andWhere("log.fiscal_year_id = :fiscalYearId", {
        fiscalYearId: filters.fiscalYearId,
      });
    }

    if (filters.currencyId) {
      query.andWhere("log.currency_id = :currencyId", {
        currencyId: filters.currencyId,
      });
    }

    query.orderBy("log.changed_at", "DESC");

    const rows = await query.getRawMany<{
      id: string;
      exchangeRateId: string;
      fiscalYearId: string;
      fiscalYearName?: string;
      currencyId: string;
      previousRate: string;
      newRate: string;
      reason: string;
      type?: "fy_set" | "mid_year";
      changedBy: string;
      changedByName?: string;
      changedAt: string;
    }>();

    return rows.map((row) => ({
      id: row.id,
      exchangeRateId: row.exchangeRateId,
      fiscalYearId: row.fiscalYearId,
      fiscalYearName: row.fiscalYearName,
      currencyId: row.currencyId,
      previousRate: Number((row as Record<string, unknown>).previousRate ?? (row as Record<string, unknown>).previousrate),
      newRate: Number((row as Record<string, unknown>).newRate ?? (row as Record<string, unknown>).newrate),
      reason: String((row as Record<string, unknown>).reason ?? ""),
      type:
        (row.type as "fy_set" | "mid_year" | undefined) ??
        (Number((row as Record<string, unknown>).previousRate ?? (row as Record<string, unknown>).previousrate) ===
          Number((row as Record<string, unknown>).newRate ?? (row as Record<string, unknown>).newrate)
          ? "fy_set"
          : "mid_year"),
      changedBy: String((row as Record<string, unknown>).changedBy ?? (row as Record<string, unknown>).changedby ?? ""),
      changedByName: row.changedByName?.trim() || undefined,
      changedAt: new Date(String((row as Record<string, unknown>).changedAt ?? (row as Record<string, unknown>).changedat ?? "")),
    }));
  }

  async findByExchangeRate(
    exchangeRateId: string,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    await this.requireExchangeRate(exchangeRateId);

    return this.findAll({ exchangeRateId });
  }

  async findByCurrencyAndFiscalYear(
    currencyId: string,
    fiscalYearId: string,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.findAll({ currencyId, fiscalYearId });
  }

  async findHistoryByCurrency(
    currencyId: string,
    fiscalYearId?: string,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.findAll({ currencyId, fiscalYearId });
  }

  private async requireExchangeRate(exchangeRateId: string): Promise<ExchangeRate> {
    const exchangeRate = await this.exchangeRateRepository.findOne({
      where: { id: exchangeRateId },
    });

    if (!exchangeRate) {
      throw new NotFoundException(
        `Exchange rate with ID ${exchangeRateId} not found`,
      );
    }

    return exchangeRate;
  }
}