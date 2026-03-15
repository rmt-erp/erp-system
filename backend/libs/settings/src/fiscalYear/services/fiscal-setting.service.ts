import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { FiscalSetting } from "../entities/fiscal-setting.entity";
import { UpdateFiscalSettingDto } from "../dto/fiscal-setting.dto";

@Injectable()
export class FiscalSettingService {
  constructor(
    @InjectRepository(FiscalSetting)
    private repo: Repository<FiscalSetting>,
  ) {}

  async createFiscalSetting(dto: any) {
    const settings = this.repo.create(dto);
    return await this.repo.save(settings);
  }

  async getFiscalSetting() {
    let settings = await this.repo.findOne({ where: {} });
    if (!settings) {
      // Create default settings if not exists
      settings = this.repo.create({
        autoCreateNextFiscalYear: true,
        autoActivateFiscalYear: true,
        lockPreviousPeriods: true,
        rolloverBalances: true,
        allowBackdatedTransactions: true,
        workingDays: [0, 1, 2, 3, 4, 5],
      });
      await this.repo.save(settings);
    }

    // Backfill for legacy rows created before workingDays persistence existed.
    if (!Array.isArray(settings.workingDays)) {
      settings.workingDays = [0, 1, 2, 3, 4, 5];
      await this.repo.save(settings);
    }

    return settings;
  }

  async updateFiscalSetting(dto: UpdateFiscalSettingDto) {
    const settings = await this.getFiscalSetting();
    Object.assign(settings, dto);
    return await this.repo.save(settings);
  }
}
