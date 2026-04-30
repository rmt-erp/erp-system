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

// All fields that a PATCH is allowed to mutate.
// Add new columns here — they'll be picked up automatically.
const PATCHABLE_FIELDS: (keyof VendorPartnerGroup)[] = [
  'name',
  'color',
  'description',
  'baseCommPct',
  'fitMargin',
  'gitMargin',
  'commissionMargin',
  'code',
  'partnerType',        // ← was missing
  'markupPercentage',   // ← was missing
  'serviceType',      // ← add
  'fuelSurcharge',    // ← add
  'airportTax',
];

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
  // @RequirePermission('vendors.manage')
  async create(@Body() dto: CreatePartnerGroupDto) {
    const count = await this.repo.count({ where: { categoryId: dto.categoryId } });
    const entity = this.repo.create({ ...dto, sortOrder: count });
    return this.repo.save(entity);
  }

  // ── PATCH /vendor-partner-groups/:id ────────────────────────────────────────
  @Patch(':id')
  // @RequirePermission('vendors.manage')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePartnerGroupDto,
  ) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');

    // Build only the fields that were explicitly sent (skip undefined).
    // categoryId is intentionally excluded — a PATCH must never move a
    // group to a different category.
    const fieldsToSet: Partial<VendorPartnerGroup> = {};
    for (const field of PATCHABLE_FIELDS) {
      if ((dto as any)[field] !== undefined) {
        (fieldsToSet as any)[field] = (dto as any)[field];
      }
    }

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
  // @RequirePermission('vendors.manage')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');
    await this.repo.softDelete(id);
  }
}