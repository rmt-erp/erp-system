import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { FiscalYear } from "../entities/fiscal-year.entity";
import { CreateFiscalYearDto } from "../dto/fiscal-year.dto";

@Injectable()
export class FiscalYearService {
  constructor(
    @InjectRepository(FiscalYear)
    private readonly fiscalYearRepo: Repository<FiscalYear>,
  ) {}

  // CREATE
  async create(dto: CreateFiscalYearDto): Promise<FiscalYear> {
    const { startDateAd, endDateAd } = dto;

    if (new Date(startDateAd) >= new Date(endDateAd)) {
      throw new BadRequestException("Start date must be before end date");
    }

    // Prevent overlapping fiscal years
    const overlapping = await this.fiscalYearRepo
      .createQueryBuilder("fy")
      .where("(fy.startDateAd <= :end AND fy.endDateAd >= :start)", {
        start: startDateAd,
        end: endDateAd,
      })
      .getOne();

    if (overlapping) {
      throw new ConflictException("Fiscal year overlaps with existing one");
    }

    const today = new Date();

    const fiscalYear = this.fiscalYearRepo.create({
      ...dto,
      isActive: new Date(startDateAd) <= today && new Date(endDateAd) >= today,
    });

    const saved = await this.fiscalYearRepo.save(fiscalYear);

    // If active deactivate others
    if (saved.isActive) {
      await this.activate(saved.id);
    }

    return saved;
  }

  // FIND ALL
  async getFiscalYearList(): Promise<FiscalYear[]> {
    return this.fiscalYearRepo.find({
      order: { startDateAd: "DESC" },
      relations: ["accountingPeriods", "holidays"],
    });
  }

  // INTERNAL: used by year-end rollover workflow
  async getActive(): Promise<FiscalYear> {
    const fiscalYear = await this.fiscalYearRepo.findOne({
      where: { isActive: true },
    });

    if (!fiscalYear) {
      throw new NotFoundException("No active fiscal year found");
    }

    return fiscalYear;
  }

  // ACTIVATE
  async activate(id: string): Promise<void> {
    const fiscalYear = await this.fiscalYearRepo.findOne({ where: { id } });

    if (!fiscalYear) throw new NotFoundException("Fiscal year not found");

    if (fiscalYear.isClosed)
      throw new BadRequestException("Cannot activate closed fiscal year");

    await this.fiscalYearRepo.manager.transaction(async (manager) => {
      await manager.update(FiscalYear, { isActive: true }, { isActive: false });
      await manager.update(FiscalYear, { id }, { isActive: true });
    });
  }

  // CLOSE
  async close(id: string): Promise<void> {
    const fiscalYear = await this.fiscalYearRepo.findOne({ where: { id } });

    if (!fiscalYear) throw new NotFoundException("Fiscal year not found");

    if (!fiscalYear.isActive)
      throw new BadRequestException("Only active fiscal year can be closed");

    if (fiscalYear.isClosed)
      throw new BadRequestException("Fiscal year already closed");

    fiscalYear.isClosed = true;
    fiscalYear.isActive = false;

    await this.fiscalYearRepo.save(fiscalYear);
  }

}
