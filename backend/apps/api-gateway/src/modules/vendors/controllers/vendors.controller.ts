import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { VendorService } from '../services/vendors.service';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
import { RequirePermission } from '@app/auth';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('/vendors')
export class VendorController {
  constructor(private readonly svc: VendorService) {}

  @Get()
  // @RequirePermission('vendors.view')
  @ApiOperation({ summary: 'List all vendors with optional filters' })
  list(@Query() query: VendorQueryDto) {
    return this.svc.list(query);
  }

  @Get('stats')
  // @RequirePermission('vendors.view')
  @ApiOperation({ summary: 'Vendor count grouped by category' })
  stats() {
    return this.svc.stats();
  }

  /**
   * NEW: GET /vendors/:id/with-group
   *
   * Returns { vendor, partnerGroup } so the frontend can display commission
   * margins (fitMargin, gitMargin, commissionMargin) that live on the partner
   * group entity — not on the vendor itself.
   *
   * Must be declared BEFORE `:id` to avoid ParseUUIDPipe swallowing "with-group"
   * as a UUID segment (NestJS matches routes top-down).
   */
  @Get(':id/with-group')
  // @RequirePermission('vendors.view')
  @ApiOperation({ summary: 'Get vendor + resolved partner group (includes commission margins)' })
  findOneWithGroup(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.findOneWithGroup(id);
  }

  @Get(':id')
  // @RequirePermission('vendors.view')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  // @RequirePermission('vendors.manage')
  @ApiOperation({ summary: 'Create a new vendor (onboard partner)' })
  create(@Body() dto: CreateVendorDto) {
    return this.svc.create(dto);
  }

  @Patch(':id')
  // @RequirePermission('vendors.manage')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateVendorDto,
  ) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  // @RequirePermission('vendors.manage')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.remove(id);
  }
}