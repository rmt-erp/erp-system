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
import { CurrentUser } from '@app/auth';

@ApiTags('CRM - Communications')
@ApiBearerAuth()
@Controller('crm/communications')
export class CommunicationsController {
    constructor(private readonly communicationsService: CommunicationsService) { }

    @Get('customer/:customerId')
    @ApiOperation({ summary: 'Get communications by customer' })
    findByCustomer(
        @Param('customerId', ParseUUIDPipe) customerId: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.communicationsService.findByCustomer(customerId, page, limit);
    }

    @Get('lead/:leadId')
    @ApiOperation({ summary: 'Get communications by lead' })
    findByLead(
        @Param('leadId', ParseUUIDPipe) leadId: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.communicationsService.findByLead(leadId, page, limit);
    }

    @Post('log-call')
    @ApiOperation({ summary: 'Log a phone call' })
    logCall(
        @Body() callData: any,
        @CurrentUser('id') userId: string,
    ) {
        return this.communicationsService.logCall({ ...callData, sentBy: userId });
    }

    @Post('log-email')
    @ApiOperation({ summary: 'Log an email sent' })
    logEmail(
        @Body() emailData: any,
        @CurrentUser('id') userId: string,
    ) {
        return this.communicationsService.logEmail({ ...emailData, sentBy: userId });
    }
}
