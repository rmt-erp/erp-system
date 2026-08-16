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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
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