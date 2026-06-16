import { Injectable, NotFoundException } from "@nestjs/common";
import { Repository } from "typeorm";
import { InjectRepository } from "@nestjs/typeorm";
import { CurrencySetting } from "@app/settings/currency/entities/currency-setting.entity";
import {
  CurrencySettingResponseDto,
  UpdateCurrencySettingDto,
} from "../dto/currency-setting.dto";
import { Currency } from "../entities/currency.entity";

@Injectable()
export class CurrencySettingService {
  constructor(
    @InjectRepository(CurrencySetting)
    private readonly settingRepo: Repository<CurrencySetting>,
    @InjectRepository(Currency)
    private readonly currencyRepo: Repository<Currency>,
  ) { }

  async getSettings(): Promise<CurrencySettingResponseDto> {
    const setting = await this.getOrCreate();
    return this.toResponse(setting);
  }

  async updateSettings(
    dto: UpdateCurrencySettingDto,
  ): Promise<CurrencySettingResponseDto> {
    const setting = await this.getOrCreate();

    if (dto.baseCurrencyId) {
      const baseCurrency = await this.currencyRepo.findOne({
        where: { id: dto.baseCurrencyId },
      });

      if (!baseCurrency) {
        throw new NotFoundException("Base currency not found");
      }

      setting.baseCurrencyId = baseCurrency.id;
    }

    if (typeof dto.perBudgetRateFreeze === "boolean") {
      setting.perBudgetRateFreeze = dto.perBudgetRateFreeze;
    }

    if (dto.invoiceDisplayCurrency) {
      setting.invoiceDisplayCurrency = dto.invoiceDisplayCurrency;
    }

    const saved = await this.settingRepo.save(setting);
    return this.toResponse(saved);
  }

  async setBaseCurrency(baseCurrencyId: string): Promise<void> {
    const baseCurrency = await this.currencyRepo.findOne({
      where: { id: baseCurrencyId },
    });

    if (!baseCurrency) {
      throw new NotFoundException("Base currency not found");
    }

    const setting = await this.getOrCreate();
    setting.baseCurrencyId = baseCurrency.id;
    await this.settingRepo.save(setting);
  }

  private async getOrCreate(): Promise<CurrencySetting> {
    const existingRows = await this.settingRepo.find({
      relations: { baseCurrency: true },
      order: { createdAt: "ASC" },
      take: 1,
    });

    const existing = existingRows[0];

    if (existing) {
      return existing;
    }

    const baseCurrency = await this.currencyRepo.findOne({
      where: { isBase: true },
      order: { createdAt: "ASC" },
    });

    const created = this.settingRepo.create({
      perBudgetRateFreeze: true,
      invoiceDisplayCurrency: "per_customer_m2",
      baseCurrencyId: baseCurrency?.id ?? null,
    });

    return this.settingRepo.save(created);
  }

  private toResponse(setting: CurrencySetting): CurrencySettingResponseDto {
    return {
      id: setting.id,
      perBudgetRateFreeze: setting.perBudgetRateFreeze,
      invoiceDisplayCurrency: setting.invoiceDisplayCurrency,
      baseCurrencyId: setting.baseCurrencyId ?? null,
      baseCurrencyCode: setting.baseCurrency?.code,
      createdAt: setting.createdAt,
      updatedAt: setting.updatedAt,
    };
  }
}
