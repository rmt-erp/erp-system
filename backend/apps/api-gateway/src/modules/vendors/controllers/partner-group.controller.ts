// controllers/partner-group.controller.ts
import { Controller, Get, Post, Patch, Delete, Body, Param, Query, ParseUUIDPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VendorPartnerGroup } from '../entities/vendor.entity';
import { CreatePartnerGroupDto, UpdatePartnerGroupDto } from '../dto/partner-group.dto';
import { NotFoundException } from '@nestjs/common';
import { RequirePermission } from '../../../../../../libs/auth/src/decorators/permissions.decorator';

@ApiTags('Vendor Partner Groups')
@ApiBearerAuth()
@Controller('/vendor-partner-groups')
export class PartnerGroupController {
  constructor(
    @InjectRepository(VendorPartnerGroup)
    private readonly repo: Repository<VendorPartnerGroup>,
  ) {}

  @Get()
  @RequirePermission('vendors.view')
  findAll(@Query('categoryId') categoryId?: string) {
    if (categoryId) {
      return this.repo.find({ where: { categoryId }, order: { sortOrder: 'ASC' } });
    }
    return this.repo.find({ order: { sortOrder: 'ASC' } });
  }

  @Post()
  @RequirePermission('vendors.manage')
  async create(@Body() dto: CreatePartnerGroupDto) {
    const count = await this.repo.count({ where: { categoryId: dto.categoryId } });
    const entity = this.repo.create({ ...dto, sortOrder: count });
    return this.repo.save(entity);
  }

  @Patch(':id')
  @RequirePermission('vendors.manage')
  async update(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdatePartnerGroupDto) {
    const item = await this.repo.findOne({ where: { id } });
    if (!item) throw new NotFoundException('Partner group not found');
    Object.assign(item, dto);
    return this.repo.save(item);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('vendors.manage')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.repo.softDelete(id);
  }
}