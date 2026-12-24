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
    BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ActivitiesService } from '../services/activities.service';
import { CommunicationsService } from '../services/communications.service';
import {
    CreateActivityDto,
    UpdateActivityDto,
    CompleteActivityDto,
    ActivityFilterDto,
} from '../dto/activity.dto';
import { CurrentUser, RequirePermission } from '@app/auth';

@ApiTags('CRM - Activities & Tasks')
@ApiBearerAuth()
@Controller('crm/activities')
export class ActivitiesController {
    constructor(private readonly activitiesService: ActivitiesService) {}

    @Post()
    @ApiOperation({ summary: 'Create a task / call reminder / follow-up' })
    @RequirePermission('crm.activities.manage')
    create(@Body() dto: CreateActivityDto, @CurrentUser('id') userId: string) {
        return this.activitiesService.create(dto, userId);
    }

    @Get()
    @ApiOperation({ summary: 'List activities/tasks with filters' })
    @RequirePermission('crm.activities.view')
    findAll(@Query() filterDto: ActivityFilterDto, @CurrentUser('id') userId: string) {
        return this.activitiesService.findAll(filterDto, userId);
    }

    @Get('due')
    @ApiOperation({ summary: "Get the current user's due/overdue tasks (dashboard widget)" })
    @RequirePermission('crm.activities.view')
    getDueTasks(@CurrentUser('id') userId: string) {
        return this.activitiesService.getDueTasks(userId);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get a single activity/task' })
    @RequirePermission('crm.activities.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.activitiesService.findOne(id);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a task/activity' })
    @RequirePermission('crm.activities.manage')
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateActivityDto, @CurrentUser('id') userId: string) {
        return this.activitiesService.update(id, dto, userId);
    }

    @Patch(':id/complete')
    @ApiOperation({ summary: 'Mark a task/activity as completed' })
    @RequirePermission('crm.activities.manage')
    complete(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteActivityDto) {
        return this.activitiesService.complete(id, dto);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete a task/activity' })
    @RequirePermission('crm.activities.manage')
    remove(@Param('id', ParseUUIDPipe) id: string) {
        return this.activitiesService.remove(id);
    }
}

/**
 * Unified chronological feed (tasks + calls + emails) for a customer or lead.
 * Registered as its own controller so the route reads as `/crm/timeline/:type/:id`
 * rather than being buried under either the activities or communications resource.
 */
@ApiTags('CRM - Timeline')
@ApiBearerAuth()
@Controller('crm/timeline')
export class TimelineController {
    constructor(
        private readonly activitiesService: ActivitiesService,
        private readonly communicationsService: CommunicationsService,
    ) {}

    @Get(':type/:id')
    @ApiOperation({ summary: 'Merged activity + communication timeline for a customer, lead, or agent' })
    @RequirePermission('crm.activities.view', 'crm.communications.view', 'vendors.view')
    async getTimeline(
        @Param('type') type: string,
        @Param('id', ParseUUIDPipe) id: string,
    ) {
        if (type !== 'customer' && type !== 'lead' && type !== 'agent') {
            throw new BadRequestException('type must be "customer", "lead", or "agent"');
        }

        const [activities, communicationsPage] = await Promise.all([
            this.activitiesService.getForEntity(type, id),
            type === 'customer'
                ? this.communicationsService.findByCustomer(id, 1, 100)
                : type === 'lead'
                    ? this.communicationsService.findByLead(id, 1, 100)
                    : this.communicationsService.findByAgent(id, 1, 100),
        ]);

        const timelineActivities = activities.map((a) => ({
            kind: 'activity' as const,
            id: a.id,
            timestamp: a.createdAt,
            activityType: a.activityType,
            status: a.status,
            subject: a.subject,
            description: a.description,
            scheduledAt: a.scheduledAt,
            completedAt: a.completedAt,
            outcome: a.outcome,
            assignedTo: a.assignedTo,
        }));

        const timelineComms = communicationsPage.data.map((c) => ({
            kind: 'communication' as const,
            id: c.id,
            timestamp: c.createdAt,
            communicationType: c.communicationType,
            direction: c.direction,
            subject: c.subject,
            message: c.message,
            callDuration: c.callDuration,
            callOutcome: c.callOutcome,
            sentAt: c.sentAt,
            openedAt: c.openedAt,
            sentBy: c.sentBy,
        }));

        const merged = [...timelineActivities, ...timelineComms].sort(
            (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
        );

        return { data: merged, total: merged.length };
    }
}