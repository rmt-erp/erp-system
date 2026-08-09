import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { EmailTemplate } from '../entities/email-template.entity';
import { CreateEmailTemplateDto, UpdateEmailTemplateDto } from '../dto/email-template.dto';

/**
 * Templates saved as "general" are labelled "General (shows everywhere)" in
 * the template form (see CATEGORY_OPTIONS in TemplateFormDialog.tsx) — they
 * are meant to appear alongside a specific category's templates in every
 * compose modal, not only when nothing is passed at all.
 */
const CATCH_ALL_CATEGORY = 'general';

@Injectable()
export class EmailTemplateService {
  constructor(
    @InjectRepository(EmailTemplate)
    private readonly repo: Repository<EmailTemplate>,
  ) {}

  /**
   * With no category, returns every template (used by the template
   * management page). With a category, returns templates in that category
   * *plus* "general" ones, since "general" is documented as showing
   * everywhere — an exact-match filter here was hiding newly created
   * general/other-category templates from category-specific compose
   * modals like the itinerary Send Email dropdown.
   */
  findAll(category?: string): Promise<EmailTemplate[]> {
    const where = category
      ? { category: category === CATCH_ALL_CATEGORY ? category : In([category, CATCH_ALL_CATEGORY]) }
      : {};
    return this.repo.find({
      where,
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
    if (category !== CATCH_ALL_CATEGORY) {
      const generalDefault = await this.repo.findOne({ where: { category: CATCH_ALL_CATEGORY, isDefault: true } });
      if (generalDefault) return generalDefault;
    }
    return this.repo.findOne({
      where: category === CATCH_ALL_CATEGORY ? { category } : { category: In([category, CATCH_ALL_CATEGORY]) },
      order: { createdAt: 'ASC' },
    });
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