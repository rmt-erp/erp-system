import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Holiday } from "../entities/holiday.entity";
import { CreateHolidayDto } from "../dto/holiday.dto";

@Injectable()
export class HolidayService {
  constructor(
    @InjectRepository(Holiday)
    private repo: Repository<Holiday>,
  ) {}

  async createHoliday(dto: CreateHolidayDto) {
    const holiday = this.repo.create({
      name: dto.name,
      dateAd: dto.date, 
      description: dto.description,
      fiscalYearId: dto.fiscalYearId,
    });
    return await this.repo.save(holiday);
  }

  async updateHoliday(id: string, dto: Partial<CreateHolidayDto>) {
    const updateData: Partial<Holiday> = {};
    if (dto.name !== undefined) updateData.name = dto.name;
    if (dto.date !== undefined) updateData.dateAd = dto.date;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.fiscalYearId !== undefined)
      updateData.fiscalYearId = dto.fiscalYearId;

    await this.repo.update(id, updateData);
    return await this.repo.findOne({ where: { id } });
  }

  async deleteHoliday(id: string) {
    return await this.repo.delete(id);
  }

  async getHolidays(fiscalYearId?: string) {
    const where = fiscalYearId ? { fiscalYearId } : {};
    return await this.repo.find({
      where,
      order: { dateAd: "ASC" },
    });
  }

  async checkHoliday(date: Date): Promise<boolean> {
    const holiday = await this.repo.findOne({
      where: { dateAd: date },
    });
    return !!holiday;
  }
}
