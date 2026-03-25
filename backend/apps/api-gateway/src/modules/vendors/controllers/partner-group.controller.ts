import {
  Controller, Get, Post, Patch, Delete, Body, Param,
  Query, ParseUUIDPipe, HttpCode, HttpStatus, NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VendorPartnerGroup } from '../entities/vendor.entity';
import { CreatePartnerGroupDto, UpdatePartnerGroupDto } from '../dto/partner-group.dto';
import { RequirePermission } from '@app/auth';

@ApiTags('Vendor Partner Groups')
@ApiBearerAuth()
@Controller('/vendor-partner-groups')
export class PartnerGroupController {
  constructor(
    @InjectRepository(VendorPartnerGroup)
    private readonly repo: Repository<VendorPartnerGroup>,
  ) {}

  // ── GET /vendor-partner-groups[?categoryId=<uuid>] ──────────────────────────
  @Get()
  @RequirePermission('vendors.view')
  async findAll(@Query('categoryId') categoryId?: string) {
    const where = categoryId ? { categoryId } : {};
    return this.repo.find({ where, order: { sortOrder: 'ASC' } });
  }

  // ── POST /vendor-partner-groups ─────────────────────────────────────────────
  @Post()
  @RequirePermission('vendors.manage')
  async create(@Body() dto: CreatePartnerGroupDto) {
    const count = await this.repo.count({ where: { categoryId: dto.categoryId } });
    const entity = this.repo.create({ ...dto, sortOrder: count });
    return this.repo.save(entity);
  }

  // ── PATCH /vendor-partner-groups/:id ────────────────────────────────────────
  @Patch(':id')
  @RequirePermission('vendors.manage')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePartnerGroupDto,
  ) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');

    // FIX: use queryBuilder UPDATE instead of repo.save() so TypeORM only
    // sets the columns we explicitly provide — it will never touch category_id
    // (or any other column) unless it's in the SET clause.
    //
    // repo.save() re-saves the entire entity after Object.assign, so if
    // categoryId is undefined/missing on the merged object, TypeORM writes
    // NULL into the category_id column, violating the NOT NULL constraint.
    //
    // We also never allow categoryId to be changed via PATCH — category
    // reassignment is a separate operation that would need its own endpoint.
    const {
      categoryId: _ignored, // never let a PATCH move a group to a different category
      ...updateFields
    } = dto as any;

    // Build only the fields that were actually sent (skip undefined)
    const fieldsToSet: Partial<VendorPartnerGroup> = {};
    if (updateFields.name             !== undefined) fieldsToSet.name             = updateFields.name;
    if (updateFields.color            !== undefined) fieldsToSet.color            = updateFields.color;
    if (updateFields.description      !== undefined) fieldsToSet.description      = updateFields.description;
    if (updateFields.baseCommPct      !== undefined) fieldsToSet.baseCommPct      = updateFields.baseCommPct;
    if (updateFields.fitMargin        !== undefined) fieldsToSet.fitMargin        = updateFields.fitMargin;
    if (updateFields.gitMargin        !== undefined) fieldsToSet.gitMargin        = updateFields.gitMargin;
    if (updateFields.commissionMargin !== undefined) fieldsToSet.commissionMargin = updateFields.commissionMargin;
    if (updateFields.code             !== undefined) fieldsToSet.code             = updateFields.code;

    if (Object.keys(fieldsToSet).length === 0) {
      // Nothing to update — return the existing record as-is
      return item;
    }

    await this.repo
      .createQueryBuilder()
      .update(VendorPartnerGroup)
      .set(fieldsToSet)
      .where('id = :id', { id })
      .execute();

    // Return the freshly loaded record
    return this.repo.findOne({ where: { id } });
  }

  // ── DELETE /vendor-partner-groups/:id ───────────────────────────────────────
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('vendors.manage')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');
    await this.repo.softDelete(id);
  }
}