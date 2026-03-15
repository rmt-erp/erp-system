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
import { CreateLeadDto, UpdateLeadDto, LeadFilterDto } from '../dto/lead.dto';
import { CurrentUser } from '@app/auth';
import { RequirePermission, OwnerOnly } from '../../../../../../libs/auth/src/decorators/permissions.decorator';


@ApiTags('CRM - Leads')
@ApiBearerAuth()
@Controller('crm/leads')
export class LeadsController {
    constructor(private readonly leadsService: LeadsService) { }

    @Post()
    @ApiOperation({ summary: 'Create a new lead' })
    @RequirePermission('sales.leads.create')
    create(@Body() createLeadDto: CreateLeadDto, @CurrentUser('id') userId: string) {
        return this.leadsService.create(createLeadDto, userId);
    }

    @Get()
    @ApiOperation({ summary: 'Get all leads with filters' })
    @RequirePermission('sales.leads.view')
    findAll(@Query() filterDto: LeadFilterDto) {
        return this.leadsService.findAll(filterDto);
    }

    @Get('stats')
    @ApiOperation({ summary: 'Get lead statistics' })
    @RequirePermission('sales.leads.view')
    getStats() {
        return this.leadsService.getLeadStats();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get a lead by ID' })
    @RequirePermission('sales.leads.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.leadsService.findOne(id);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a lead' })
    @RequirePermission('sales.leads.edit', 'sales.leads.edit_own')
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() updateLeadDto: UpdateLeadDto,
    ) {
        return this.leadsService.update(id, updateLeadDto);
    }

    @Patch(':id/status')
    @ApiOperation({ summary: 'Update lead status' })
    @RequirePermission('sales.leads.edit', 'sales.leads.edit_own')
    updateStatus(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('status') status: string,
        @Body('reason') reason?: string,
    ) {
        return this.leadsService.updateStatus(id, status as any, reason);
    }

    @Patch(':id/assign')
    @ApiOperation({ summary: 'Assign lead to a user' })
    @RequirePermission('sales.leads.edit', 'sales.leads.edit_own')
    assignLead(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('assignedTo') assignedTo: string,
    ) {
        return this.leadsService.assignLead(id, assignedTo);
    }

    @Post(':id/convert')
    @ApiOperation({ summary: 'Convert lead to customer' })
    convertToCustomer(
        @Param('id', ParseUUIDPipe) id: string,
        @Body('customerId') customerId: string,
    ) {
        return this.leadsService.convertToCustomer(id, customerId);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete a lead' })
    @RequirePermission('sales.leads.delete')
    remove(@Param('id', ParseUUIDPipe) id: string) {
        return this.leadsService.remove(id);
    }
}
