import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, ParseUUIDPipe, HttpCode, HttpStatus,
  UseInterceptors, UploadedFile, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { VendorService } from '../services/vendors.service';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
import { VendorChangeLogQueryDto } from '../dto/vendor-change-log-dto';
import { CurrentUser, RequirePermission } from '@app/auth';

const VENDOR_DOCS_DIR = join(process.cwd(), 'uploads', 'vendor', 'docs');

const docStorage = diskStorage({
  destination: (_req, _file, cb) => {
    if (!existsSync(VENDOR_DOCS_DIR)) {
      mkdirSync(VENDOR_DOCS_DIR, { recursive: true });
    }
    cb(null, VENDOR_DOCS_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
  },
});

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('/vendors')
export class VendorController {
  constructor(private readonly svc: VendorService) {}

  // ── IMPORTANT: static + sub-path routes MUST be declared before bare /:id ──
  // NestJS matches in declaration order. @Get(':id') will greedily capture
  // 'stats', 'change-logs', etc. as the :id value if placed first.

  // ── Static collection routes ───────────────────────────────────────────────

  // `vendors.lookup` = "use vendors inside other screens" (itinerary planner,
  // pricing, bookings…) WITHOUT the Vendors menu / pages. It only unlocks the
  // two read endpoints those screens call — GET /vendors and GET /vendors/:id.
  // Everything else here (stats, with-group, change-logs, create/edit/delete…)
  // stays behind `vendors.view` / the write permissions, i.e. the "full page"
  // experience.
  @Get()
  @ApiOperation({ summary: 'List all vendors with optional filters' })
  @RequirePermission('vendors.view', 'vendors.lookup')
  list(@Query() query: VendorQueryDto) {
    return this.svc.list(query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Vendor count grouped by category' })
  @RequirePermission('vendors.view')
  stats() {
    return this.svc.stats();
  }

  // ── Sub-resource routes (declare before bare :id) ──────────────────────────

  @Get(':id/with-group')
  @ApiOperation({ summary: 'Get vendor + resolved partner group (includes commission margins)' })
  @RequirePermission('vendors.view')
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
  @RequirePermission('vendors.view')
  recentChangeLogs(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.getRecentChangeLogs(id, 5);
  }

  /**
   * GET /vendors/:id/change-logs
   * Full paginated audit trail with optional filters.
   */
  @Get(':id/change-logs')
  @ApiOperation({ summary: 'Paginated change-log for a vendor' })
  @RequirePermission('vendors.view')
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
   *
   * Treated as a mutation of the vendor record, so it requires edit rights
   * (not just the ability to view the audit trail).
   */
  @Post(':vendorId/change-logs/:logId/revert')
  @ApiOperation({ summary: 'Revert vendor to the state captured in a change-log entry' })
  @RequirePermission('vendors.edit')
  revertToLog(
    @Param('vendorId', new ParseUUIDPipe()) vendorId: string,
    @Param('logId',    new ParseUUIDPipe()) logId:    string,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.revertToLog(vendorId, logId, userId);
  }

  // ── Document Upload ────────────────────────────────────────────────────────

  @Post('upload-doc')
  @ApiOperation({ summary: 'Upload a vendor compliance document. Returns the saved file path.' })
  @ApiConsumes('multipart/form-data')
  @RequirePermission('vendors.create', 'vendors.edit')
  @UseInterceptors(FileInterceptor('file', {
    storage: docStorage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
    fileFilter: (_req, file, cb) => {
      const allowed = ['.pdf', '.jpg', '.jpeg', '.png'];
      if (allowed.includes(extname(file.originalname).toLowerCase())) {
        cb(null, true);
      } else {
        cb(new BadRequestException('Only PDF, JPG and PNG files are allowed'), false);
      }
    },
  }))
  uploadDoc(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file provided');
    // Return a relative path that can be stored in the DB and served statically
    const relativePath = `uploads/vendor/docs/${file.filename}`;
    return { path: relativePath, originalName: file.originalname, size: file.size };
  }

  // ── Bare :id routes LAST ───────────────────────────────────────────────────

  @Get(':id')
  @RequirePermission('vendors.view', 'vendors.lookup')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new vendor (onboard partner)' })
  @RequirePermission('vendors.create')
  create(
    @Body() dto: CreateVendorDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.create(dto, userId);
  }

  @Patch(':id')
  @RequirePermission('vendors.edit')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateVendorDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.update(id, dto, userId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('vendors.delete')
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.remove(id, userId);
  }

  @Post('import')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Copy vendors from one fiscal year into another' })
  @RequirePermission('vendors.create')
  importFromFiscalYear(
    @Body() body: { sourceFiscalYearId: string; targetFiscalYearId: string },
  ) {
    return this.svc.importFromFiscalYear(body.sourceFiscalYearId, body.targetFiscalYearId);
  }
}