import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Body,
    Param,
    ParseUUIDPipe,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LeadSourcesService } from '../services/lead-sources.service';
import { CreateLeadSourceDto, UpdateLeadSourceDto } from '../dto/lead-source.dto';
import { RequirePermission } from '@app/auth';

@ApiTags('CRM - Lead Sources')
@ApiBearerAuth()
@Controller('crm/lead-sources')
export class LeadSourcesController {
    constructor(private readonly svc: LeadSourcesService) { }

    @Get()
    @ApiOperation({ summary: 'List all lead sources' })
    @RequirePermission('crm.leadSources.view', 'crm.leads.view', 'crm.leads.create')
    findAll() {
        return this.svc.findAll();
    }

    @Post()
    @ApiOperation({ summary: 'Create a lead source' })
    @RequirePermission('crm.leadSources.manage')
    create(@Body() dto: CreateLeadSourceDto) {
        return this.svc.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a lead source' })
    @RequirePermission('crm.leadSources.manage')
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadSourceDto) {
        return this.svc.update(id, dto);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({ summary: 'Delete a lead source' })
    @RequirePermission('crm.leadSources.manage')
    remove(@Param('id', ParseUUIDPipe) id: string) {
        return this.svc.remove(id);
    }
}