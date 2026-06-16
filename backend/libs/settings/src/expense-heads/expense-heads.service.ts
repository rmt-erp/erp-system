import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExpenseHead } from './entities/expense-heads.entity';
import { CreateExpenseHeadDto, UpdateExpenseHeadDto } from './dto/expense-heads.dto';

@Injectable()
export class ExpenseHeadService {
  constructor(
    @InjectRepository(ExpenseHead)
    private readonly repo: Repository<ExpenseHead>,
  ) {}

  async findAll(): Promise<ExpenseHead[]> {
    return this.repo.find({ order: { category: 'ASC', name: 'ASC' } });
  }

  async findOne(id: string): Promise<ExpenseHead> {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException(`ExpenseHead ${id} not found`);
    return item;
  }

  async create(dto: CreateExpenseHeadDto): Promise<ExpenseHead> {
    const entity = this.repo.create({
      ...dto,
      tdsRate: dto.tdsApplicable ? (dto.tdsRate ?? 15) : null,
    });
    return this.repo.save(entity);
  }

  async update(id: string, dto: UpdateExpenseHeadDto): Promise<ExpenseHead> {
    const entity = await this.findOne(id);
    Object.assign(entity, {
      ...dto,
      tdsRate:
        dto.tdsApplicable !== undefined
          ? dto.tdsApplicable
            ? (dto.tdsRate ?? entity.tdsRate ?? 15)
            : null
          : entity.tdsRate,
    });
    return this.repo.save(entity);
  }

  async remove(id: string): Promise<void> {
    const entity = await this.findOne(id);
    await this.repo.remove(entity);
  }
}