import { Injectable, NotFoundException, BadRequestException, Inject, forwardRef } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { YearEndRollover } from "../entities/year-end-rollover.entity";
import { CreateYearEndRolloverDto } from "../dto/year-end-rollover.dto";
import { FiscalYearService } from "./fiscal-year.service";

@Injectable()
export class YearEndRolloverService {
  constructor(
    @InjectRepository(YearEndRollover)
    private repo: Repository<YearEndRollover>,
    @Inject(forwardRef(() => FiscalYearService))
    private fiscalYearService: FiscalYearService,
  ) {}

  async validateRollover(currentId: string, nextId: string) {
    if (currentId === nextId) {
      throw new BadRequestException("Current and next fiscal year cannot be the same");
    }
    
    const currentFy = await this.fiscalYearService.getActive();
    if (currentFy.id !== currentId) {
      throw new BadRequestException("Current fiscal year is not active");
    }

    return true;
  }

  async executeYearEndRollover(dto: CreateYearEndRolloverDto) {
    await this.validateRollover(dto.fiscalYearId, dto.nextFiscalYearId);
    
    const rollover = this.repo.create({
      ...dto,
      status: "completed",
      executedAt: new Date(),
    });

    await this.closePreviousFiscalYear(dto.fiscalYearId);
    await this.activateNextFiscalYear(dto.nextFiscalYearId);

    return await this.repo.save(rollover);
  }

  async closePreviousFiscalYear(id: string) {
    return await this.fiscalYearService.close(id);
  }

  async activateNextFiscalYear(id: string) {
    return await this.fiscalYearService.activate(id);
  }

  async getRolloverHistory() {
    return await this.repo.find({
      order: { executedAt: "DESC" },
    });
  }
}
