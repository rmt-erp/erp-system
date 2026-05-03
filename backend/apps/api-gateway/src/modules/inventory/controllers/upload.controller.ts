import {
  Controller, Post, UploadedFile, UploadedFiles,
  UseInterceptors, HttpCode, HttpStatus, BadRequestException,
  Req, Param,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { extname, join } from 'path';
import { ApiTags, ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { RequirePermission } from '@app/auth';
import type { Request as ExpressRequest } from 'express';
import * as fs from 'fs';
import { InventoryService } from '../services/inventory.service';

// ── Directory helpers ─────────────────────────────────────────────────────────

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const UPLOAD_ROOT       = join(process.cwd(), 'uploads');
const LOGO_DIR          = join(UPLOAD_ROOT, 'agent-logos');
const PERSON_DIR        = join(UPLOAD_ROOT, 'person-images');
const RESOURCE_DIR      = join(UPLOAD_ROOT, 'person-resources');
const GUIDE_LICENSE_DIR = join(UPLOAD_ROOT, 'guide-licenses');

ensureDir(LOGO_DIR);
ensureDir(PERSON_DIR);
ensureDir(RESOURCE_DIR);
ensureDir(GUIDE_LICENSE_DIR);

// ── Multer storage factories ──────────────────────────────────────────────────

function makeStorage(dir: string) {
  return diskStorage({
    destination: (_req, _file, cb) => cb(null, dir),
    filename: (_req, file, cb) => {
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${unique}${extname(file.originalname).toLowerCase()}`);
    },
  });
}

// ── File filters ──────────────────────────────────────────────────────────────

const imageFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  if (!file.mimetype.startsWith('image/')) {
    return cb(new BadRequestException('Only image files are allowed'), false);
  }
  cb(null, true);
};

const resourceFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  const allowed = [
    'image/jpeg', 'image/png', 'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ];
  if (!allowed.includes(file.mimetype)) {
    return cb(new BadRequestException('File type not allowed'), false);
  }
  cb(null, true);
};

/**
 * Accepts Excel (.xlsx, .xls) and CSV files for spreadsheet import endpoints.
 * Uses the file extension as a fallback because some clients send
 * "application/octet-stream" for CSV files.
 */
const spreadsheetFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  const allowedMimes = [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
    'application/vnd.ms-excel',                                           // .xls
    'text/csv',
    'application/csv',
    'text/plain',           // some OS/browsers send CSV as text/plain
    'application/octet-stream',
  ];
  const ext = extname(file.originalname).toLowerCase();
  const allowedExts = ['.xlsx', '.xls', '.csv'];

  if (!allowedMimes.includes(file.mimetype) && !allowedExts.includes(ext)) {
    return cb(
      new BadRequestException('Please upload a valid Excel (.xlsx, .xls) or CSV file.'),
      false,
    );
  }
  cb(null, true);
};

// ── Controller ────────────────────────────────────────────────────────────────

@ApiTags('File Upload')
@ApiBearerAuth()
@Controller('/inventory/upload')
export class UploadController {
  constructor(private readonly inventoryService: InventoryService) {}

  private baseUrl(req: ExpressRequest): string {
    return (
      process.env.API_BASE_URL ??
      `${req.protocol}://${req.get('host')}`
    );
  }

  // ── Agent Logo ──────────────────────────────────────────────────────────────

  @Post('agent-logo')
  @RequirePermission('settings.manage')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', {
    storage: makeStorage(LOGO_DIR),
    fileFilter: imageFilter,
    limits: { fileSize: 2 * 1024 * 1024 },
  }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  uploadAgentLogo(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: ExpressRequest,
  ) {
    if (!file) throw new BadRequestException('No file received');
    const url = `${this.baseUrl(req)}/static/agent-logos/${file.filename}`;
    return { url };
  }

  // ── Person Image (Road Captain / Vehicle Consultant / Sales Person) ──────────
  // POST /inventory/upload/person-image/:type

  @Post('person-image/:type')
  @RequirePermission('settings.manage')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', {
    storage: makeStorage(PERSON_DIR),
    fileFilter: imageFilter,
    limits: { fileSize: 2 * 1024 * 1024 },
  }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  uploadPersonImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: ExpressRequest,
    @Param('type') _type: string,
  ) {
    if (!file) throw new BadRequestException('No file received');
    const url = `${this.baseUrl(req)}/static/person-images/${file.filename}`;
    return { url };
  }

  // ── Person Resource Files (multiple) ────────────────────────────────────────
  // POST /inventory/upload/person-resource/:type

  @Post('person-resource/:type')
  @RequirePermission('settings.manage')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FilesInterceptor('files', 10, {
    storage: makeStorage(RESOURCE_DIR),
    fileFilter: resourceFilter,
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } },
    },
  })
  uploadPersonResources(
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: ExpressRequest,
    @Param('type') _type: string,
  ) {
    if (!files?.length) throw new BadRequestException('No files received');
    const base = this.baseUrl(req);
    return {
      urls: files.map(f => `${base}/static/person-resources/${f.filename}`),
    };
  }

  // ── Guide License ────────────────────────────────────────────────────────────

  @Post('guide-license')
  @HttpCode(HttpStatus.OK)
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', {
    storage: makeStorage(GUIDE_LICENSE_DIR),
    fileFilter: resourceFilter,
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  uploadGuideLicense(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: ExpressRequest,
  ) {
    if (!file) throw new BadRequestException('No file uploaded');
    return { url: `${this.baseUrl(req)}/static/guide-licenses/${file.filename}` };
  }

  @Post('airport-taxes/import')
  @RequirePermission('settings.manage')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(), // keep in buffer — no disk write needed for import
    fileFilter: spreadsheetFilter,
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  async importAirportTaxes(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded.');
    return this.inventoryService.importAirportTaxes(file.buffer);
  }

  @Post('fuel-surcharges/import')
  @RequirePermission('settings.manage')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    fileFilter: spreadsheetFilter,
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  async importFuelSurcharges(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded.');
    return this.inventoryService.importFuelSurcharges(file.buffer);
  }
}