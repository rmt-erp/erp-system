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

const PATCHABLE_FIELDS: (keyof VendorPartnerGroup)[] = [
  'name',
  'color',
  'description',
  'baseCommPct',
  'fitMargin',
  'gitMargin',
  'commissionMargin',
  'code',
  'partnerType',
  'markupPercentage',
  'serviceType',
  'airlineType',
  'fuelSurcharge',
  'airportTax',
  'isUsd',
];

@ApiTags('Vendor Partner Groups')
@ApiBearerAuth()
@Controller('/vendor-partner-groups')
export class PartnerGroupController {
  constructor(
    @InjectRepository(VendorPartnerGroup)
    private readonly repo: Repository<VendorPartnerGroup>,
  ) {}

  // Lookup roles need this list too: the itinerary/booking airline picker groups
  // airline services by partner group (and pricing uses its margins).
  @Get()
  @RequirePermission('vendors.view', 'vendors.lookup', 'services.lookup')
  async findAll(
    @Query('categoryId') categoryId?: string,
    @Query('airlineType') airlineType?: string,
    @Query('strict') strict?: string,   // ← add this
  ) {
    const qb = this.repo
      .createQueryBuilder('g')
      .orderBy('g.sort_order', 'ASC');

    if (categoryId) {
      qb.andWhere('g.category_id = :categoryId', { categoryId });
    }

    if (airlineType) {
      if (strict === 'true') {
        // Service form: only show correctly-tagged groups
        qb.andWhere('g.airline_type = :airlineType', { airlineType });
      } else {
        // Groups modal (listAll): include legacy null-typed groups too
        qb.andWhere(
          '(g.airline_type = :airlineType OR g.airline_type IS NULL)',
          { airlineType },
        );
      }
    }

    return qb.getMany();
  }

  // ── POST ─────────────────────────────────────────────────────────────────────
  @Post()
  @RequirePermission('vendors.create')
  async create(@Body() dto: CreatePartnerGroupDto) {
    const count  = await this.repo.count({ where: { categoryId: dto.categoryId } });
    const entity = this.repo.create({ ...dto, sortOrder: count });
    return this.repo.save(entity);
  }

  // ── PATCH ────────────────────────────────────────────────────────────────────
  @Patch(':id')
  @RequirePermission('vendors.edit')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePartnerGroupDto,
  ) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');

    const fieldsToSet: Partial<VendorPartnerGroup> = {};
    for (const field of PATCHABLE_FIELDS) {
      if ((dto as any)[field] !== undefined) {
        (fieldsToSet as any)[field] = (dto as any)[field];
      }
    }

    if (Object.keys(fieldsToSet).length === 0) return item;

    await this.repo
      .createQueryBuilder()
      .update(VendorPartnerGroup)
      .set(fieldsToSet)
      .where('id = :id', { id })
      .execute();

    return this.repo.findOne({ where: { id } });
  }

  // ── DELETE ───────────────────────────────────────────────────────────────────
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('vendors.delete')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');
    await this.repo.softDelete(id);
  }
}