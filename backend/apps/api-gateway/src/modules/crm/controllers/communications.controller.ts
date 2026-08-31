import {
    Controller,
    Get,
    Post,
    Body,
    Param,
    Query,
    ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CommunicationsService } from '../services/communications.service';
import { CurrentUser, RequirePermission } from '@app/auth';

// NOTE: this controller previously had NO permission decorators at all,
// despite crm.communications.view / crm.communications.log already existing
// in permissions.ts and being assigned to roles in permissions.yml — every
// endpoint was reachable by anyone with a valid session (JwtAuthGuard +
// PermissionsGuard are global via APP_GUARD, but PermissionsGuard passes
// routes through when no @RequirePermission is present). Added guards to
// match every other CRM controller (see LeadsController) and the sibling
// EmailLogController.
@ApiTags('CRM - Communications')
@ApiBearerAuth()
@Controller('crm/communications')
export class CommunicationsController {
    constructor(private readonly communicationsService: CommunicationsService) { }

    @Get('customer/:customerId')
    @RequirePermission('crm.communications.view')
    @ApiOperation({ summary: 'Get communications by customer' })
    findByCustomer(
        @Param('customerId', ParseUUIDPipe) customerId: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.communicationsService.findByCustomer(customerId, page, limit);
    }

    @Get('lead/:leadId')
    @RequirePermission('crm.communications.view')
    @ApiOperation({ summary: 'Get communications by lead' })
    findByLead(
        @Param('leadId', ParseUUIDPipe) leadId: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.communicationsService.findByLead(leadId, page, limit);
    }

    @Get('agent/:agentId')
    @RequirePermission('crm.communications.view')
    @ApiOperation({ summary: 'Get communications by agent (B2B partner) — Agent 360 timeline' })
    findByAgent(
        @Param('agentId', ParseUUIDPipe) agentId: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.communicationsService.findByAgent(agentId, page, limit);
    }

    @Post('log-call')
    @RequirePermission('crm.communications.log')
    @ApiOperation({ summary: 'Log a phone call' })
    logCall(
        @Body() callData: any,
        @CurrentUser('id') userId: string,
    ) {
        return this.communicationsService.logCall({ ...callData, sentBy: userId });
    }

    @Post('log-email')
    @RequirePermission('crm.communications.log')
    @ApiOperation({ summary: 'Log an email sent' })
    logEmail(
        @Body() emailData: any,
        @CurrentUser('id') userId: string,
    ) {
        return this.communicationsService.logEmail({ ...emailData, sentBy: userId });
    }
}