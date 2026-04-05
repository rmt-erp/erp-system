import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { VendorService } from '../services/vendors.service';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
import { VendorChangeLogQueryDto } from '../dto/vendor-change-log-dto';
import { CurrentUser } from '@app/auth';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('/vendors')
export class VendorController {
  constructor(private readonly svc: VendorService) {}

  // ── IMPORTANT: static + sub-path routes MUST be declared before bare /:id ──
  // NestJS matches in declaration order. @Get(':id') will greedily capture
  // 'stats', 'change-logs', etc. as the :id value if placed first.

  // ── Static collection routes ───────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'List all vendors with optional filters' })
  list(@Query() query: VendorQueryDto) {
    return this.svc.list(query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Vendor count grouped by category' })
  stats() {
    return this.svc.stats();
  }

  // ── Sub-resource routes (declare before bare :id) ──────────────────────────

  @Get(':id/with-group')
  @ApiOperation({ summary: 'Get vendor + resolved partner group (includes commission margins)' })
  findOneWithGroup(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.findOneWithGroup(id);
  }

  /**
   * GET /vendors/:id/change-logs/recent
   * Returns the last 5 entries for the Dashboard "Recent Activity" widget.
   * MUST be declared before GET :id/change-logs to avoid /recent being
   * treated as a page query param.
   */
  @Get(':id/change-logs/recent')
  @ApiOperation({ summary: 'Last 5 change-log entries (Dashboard widget)' })
  recentChangeLogs(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.getRecentChangeLogs(id, 5);
  }

  /**
   * GET /vendors/:id/change-logs
   * Full paginated audit trail with optional filters.
   */
  @Get(':id/change-logs')
  @ApiOperation({ summary: 'Paginated change-log for a vendor' })
  changeLogs(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: VendorChangeLogQueryDto,
  ) {
    return this.svc.getChangeLogs(id, query);
  }

  /**
   * POST /vendors/:vendorId/change-logs/:logId/revert
   * Reverts the vendor to the snapshot stored in a specific change-log entry.
   * For UPDATE logs  → restores previousData.
   * For DELETE logs  → re-creates the vendor from previousData.
   * For CREATE logs  → not supported (returns 400).
   */
  @Post(':vendorId/change-logs/:logId/revert')
  @ApiOperation({ summary: 'Revert vendor to the state captured in a change-log entry' })
  revertToLog(
    @Param('vendorId', new ParseUUIDPipe()) vendorId: string,
    @Param('logId',    new ParseUUIDPipe()) logId:    string,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.revertToLog(vendorId, logId, userId);
  }

  // ── Bare :id routes LAST ───────────────────────────────────────────────────

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new vendor (onboard partner)' })
  create(
    @Body() dto: CreateVendorDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.create(dto, userId);
  }

  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateVendorDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.update(id, dto, userId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.remove(id, userId);
  }
}