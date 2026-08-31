import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CrmAnalyticsService } from '../services/crm-analytics.service';
import { RequirePermission } from '@app/auth';

/**
 * Phase 5 — CRM analytics. Gated on crm.leads.view, same precedent as
 * crm/pipeline/page.tsx's backing calls: there's no dedicated
 * crm.analytics.view permission, and this is a read-only report over data
 * every CRM user with lead visibility already sees piece-by-piece.
 */
@ApiTags('CRM - Analytics')
@ApiBearerAuth()
@Controller('crm/analytics')
export class CrmAnalyticsController {
  constructor(private readonly analyticsService: CrmAnalyticsService) {}

  @Get()
  @ApiOperation({ summary: 'Pipeline value by stage, lead-source funnel revenue, and quotation win-rate/time-to-close' })
  @RequirePermission('crm.leads.view')
  getAnalytics() {
    return this.analyticsService.getAnalytics();
  }

  @Get('reminders')
  @ApiOperation({ summary: 'Upcoming follow-ups, expiring quotations, and expiring documents — lightweight summary for dashboard widgets' })
  @RequirePermission('crm.leads.view')
  getUpcomingReminders() {
    return this.analyticsService.getUpcomingReminders();
  }
}