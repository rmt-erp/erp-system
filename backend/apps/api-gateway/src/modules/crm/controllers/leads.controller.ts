import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    Query,
    ParseUUIDPipe,
    UploadedFile,
    UseInterceptors,
    BadRequestException,
    Req,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import * as fs from 'fs';
import type { Request as ExpressRequest } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { LeadsService } from '../services/leads.service';
import {
    CreateLeadDto,
    UpdateLeadDto,
    LeadFilterDto,
    BulkAssignDto,
    BulkTemperatureDto,
    BulkStatusDto,
    BulkLeadIdsDto,
} from '../dto/lead.dto';
import { CurrentUser } from '@app/auth';
import { RequirePermission, OwnerOnly } from '@app/auth';

// ── Passport/ID scan upload (Zoho-style guest section) ───────────────────────
const PASSPORT_SCAN_DIR = join(process.cwd(), 'uploads', 'lead-passport-scans');
if (!fs.existsSync(PASSPORT_SCAN_DIR)) fs.mkdirSync(PASSPORT_SCAN_DIR, { recursive: true });

const passportScanFilter = (_req: any, file: Express.Multer.File, cb: any) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
        return cb(new BadRequestException('Only JPEG, PNG, WEBP, or PDF files are allowed'), false);
    }
    cb(null, true);
};


@ApiTags('CRM - Leads')
@ApiBearerAuth()
@Controller('crm/leads')
export class LeadsController {
    constructor(private readonly leadsService: LeadsService) { }

    @Post()
    @ApiOperation({ summary: 'Create a new lead' })
    @RequirePermission('crm.leads.create')
    create(@Body() createLeadDto: CreateLeadDto, @CurrentUser('id') userId: string) {
        return this.leadsService.create(createLeadDto, userId);
    }

    @Get()
    @ApiOperation({ summary: 'Get all leads with filters' })
    @RequirePermission('crm.leads.view')
    findAll(@Query() filterDto: LeadFilterDto) {
        return this.leadsService.findAll(filterDto);
    }

    @Get('stats')
    @ApiOperation({ summary: 'Get lead statistics' })
    @RequirePermission('crm.leads.view')
    getStats() {
        return this.leadsService.getLeadStats();
    }

    @Patch('bulk/assign')
    @ApiOperation({ summary: 'Assign multiple leads to a user at once' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    bulkAssign(@Body() dto: BulkAssignDto) {
        return this.leadsService.bulkAssign(dto);
    }

    @Patch('bulk/temperature')
    @ApiOperation({ summary: 'Mark multiple leads as hot/warm/cold at once' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    bulkTemperature(@Body() dto: BulkTemperatureDto) {
        return this.leadsService.bulkUpdateTemperature(dto);
    }

    @Patch('bulk/status')
    @ApiOperation({ summary: 'Move multiple leads to a pipeline stage at once' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    bulkStatus(@Body() dto: BulkStatusDto) {
        return this.leadsService.bulkUpdateStatus(dto);
    }

    @Post('bulk/delete')
    @ApiOperation({ summary: 'Delete multiple leads at once' })
    @RequirePermission('crm.leads.delete')
    bulkDelete(@Body() dto: BulkLeadIdsDto) {
        return this.leadsService.bulkRemove(dto.ids);
    }

    @Post('upload/passport-scan')
    @ApiOperation({ summary: 'Upload a passport/ID scan for a guest — returns a URL to store on the guest entry' })
    @RequirePermission('crm.leads.create', 'crm.leads.edit', 'crm.leads.edit_own')
    @HttpCode(HttpStatus.OK)
    @UseInterceptors(FileInterceptor('file', {
        storage: diskStorage({
            destination: (_req, _file, cb) => cb(null, PASSPORT_SCAN_DIR),
            filename: (_req, file, cb) => {
                const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
                cb(null, `${unique}${extname(file.originalname).toLowerCase()}`);
            },
        }),
        fileFilter: passportScanFilter,
        limits: { fileSize: 10 * 1024 * 1024 },
    }))
    @ApiConsumes('multipart/form-data')
    @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
    uploadPassportScan(@UploadedFile() file: Express.Multer.File, @Req() req: ExpressRequest) {
        if (!file) throw new BadRequestException('No file received');
        const base = process.env.API_BASE_URL ?? `${req.protocol}://${req.get('host')}`;
        return { url: `${base}/static/lead-passport-scans/${file.filename}` };
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get a lead by ID' })
    @RequirePermission('crm.leads.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.leadsService.findOne(id);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a lead' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() updateLeadDto: UpdateLeadDto,
    ) {
        return this.leadsService.update(id, updateLeadDto);
    }

    @Patch(':id/status')
    @ApiOperation({ summary: 'Update lead status' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    updateStatus(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('status') status: string,
        @Body('reason') reason?: string,
    ) {
        return this.leadsService.updateStatus(id, status as any, reason);
    }

    @Patch(':id/assign')
    @ApiOperation({ summary: 'Assign lead to a user' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    assignLead(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('assignedTo') assignedTo: string,
    ) {
        return this.leadsService.assignLead(id, assignedTo);
    }

    @Post(':id/convert')
    @ApiOperation({ summary: 'Convert lead to customer' })
    @RequirePermission('crm.leads.edit', 'crm.leads.edit_own')
    convertToCustomer(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('customerId') customerId: string,
    ) {
        return this.leadsService.convertToCustomer(id, customerId);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete a lead' })
    @RequirePermission('crm.leads.delete')
    remove(@Param('id', ParseUUIDPipe) id: string) {
        return this.leadsService.remove(id);
    }
}