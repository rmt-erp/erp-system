import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailTemplate } from '../entities/email-template.entity';
import { CreateEmailTemplateDto, UpdateEmailTemplateDto } from '../dto/email-template.dto';

@Injectable()
export class EmailTemplateService {
  constructor(
    @InjectRepository(EmailTemplate)
    private readonly repo: Repository<EmailTemplate>,
  ) {}

  findAll(category?: string): Promise<EmailTemplate[]> {
    return this.repo.find({
      where: category ? { category } : {},
      order: { isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<EmailTemplate> {
    const t = await this.repo.findOne({ where: { id } });
    if (!t) throw new NotFoundException('Email template not found');
    return t;
  }

  /** The template a compose modal should preselect for a given category. */
  async findDefault(category: string): Promise<EmailTemplate | null> {
    const byCategory = await this.repo.findOne({ where: { category, isDefault: true } });
    if (byCategory) return byCategory;
    return this.repo.findOne({ where: { category }, order: { createdAt: 'ASC' } });
  }

  async create(dto: CreateEmailTemplateDto): Promise<EmailTemplate> {
    if (dto.isDefault) await this.clearDefault(dto.category ?? 'general');
    const template = this.repo.create({
      ...dto,
      category: dto.category ?? 'general',
      placeholders: dto.placeholders ?? [],
    });
    return this.repo.save(template);
  }

  async update(id: string, dto: UpdateEmailTemplateDto): Promise<EmailTemplate> {
    const template = await this.findOne(id);
    if (dto.isDefault) await this.clearDefault(dto.category ?? template.category);
    Object.assign(template, dto);
    return this.repo.save(template);
  }

  async remove(id: string): Promise<{ success: true }> {
    const template = await this.findOne(id);
    await this.repo.remove(template);
    return { success: true };
  }

  private async clearDefault(category: string): Promise<void> {
    await this.repo.update({ category, isDefault: true }, { isDefault: false });
  }
}