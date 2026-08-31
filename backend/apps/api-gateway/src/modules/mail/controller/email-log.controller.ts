import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { EmailLogService } from '../services/email-log.service';
import { EmailLogQueryDto } from '../dto/email-log-query.dto';
import { RequirePermission } from '@app/auth';

// Previously ungated — anyone with a valid session could read every sent
// email's full body/recipients regardless of role. Guarded the same way as
// the rest of the CRM controllers now that this page (Sent Emails / CRM ->
// Email Logs) surfaces customer/agent identity via recipientType/customerId/
// leadId/agentId, not just raw addresses.
@ApiTags('CRM - Email Logs')
@ApiBearerAuth()
@Controller('email-logs')
export class EmailLogController {
  constructor(private readonly service: EmailLogService) {}

  @Get()
  @ApiOperation({ summary: 'List sent/failed emails, filterable by recipient type (B2B agent vs B2C customer/lead), itinerary, customer, lead, or agent' })
  @RequirePermission('crm.communications.view')
  findAll(@Query() query: EmailLogQueryDto) {
    return this.service.findAll(query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Sent/failed counts, plus a B2B agent vs B2C customer breakdown' })
  @RequirePermission('crm.communications.view')
  stats() {
    return this.service.stats();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single email log, including the rendered body that was actually sent' })
  @RequirePermission('crm.communications.view')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }
}