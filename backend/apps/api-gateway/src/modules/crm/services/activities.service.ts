import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import { Activity } from '../entities/activity.entity';
import { Customer } from '../entities/customer.entity';
import { Lead } from '../entities/lead.entity';
import { User } from '@app/auth';
import { NotificationService } from '@app/notification';
import { sendTaskAssignmentEmails } from '../../shared/task-assignment-email';
import {
    ActivityFilterDto,
    ActivityStatus,
    CompleteActivityDto,
    CreateActivityDto,
    UpdateActivityDto,
} from '../dto/activity.dto';

@Injectable()
export class ActivitiesService {
    private readonly logger = new Logger(ActivitiesService.name);

    constructor(
        @InjectRepository(Activity)
        private readonly activityRepository: Repository<Activity>,
        @InjectRepository(Customer)
        private readonly customerRepository: Repository<Customer>,
        @InjectRepository(Lead)
        private readonly leadRepository: Repository<Lead>,
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        private readonly notificationService: NotificationService,
    ) {}

    async create(dto: CreateActivityDto, userId?: string): Promise<Activity> {
        const activity = this.activityRepository.create({
            ...dto,
            scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : undefined,
            // Respect an explicit initial status/priority from the form (the
            // Lead detail page's inline Task composer lets the user pick
            // both); default to pending/medium when omitted so every other
            // caller (quick "New task"/"New meeting" dialogs) keeps working
            // unchanged.
            status: dto.status ?? ActivityStatus.PENDING,
            priority: dto.priority ?? 'medium',
            createdBy: userId,
        });
        const saved = await this.activityRepository.save(activity);
        void this.announceAssignment(saved, userId);
        return saved;
    }

    async findAll(filterDto: ActivityFilterDto, currentUserId?: string) {
        const {
            customerId,
            leadId,
            agentId,
            assignedTo,
            status,
            priority,
            activityType,
            dueOnly,
            myTasksOnly,
            page = 1,
            limit = 20,
        } = filterDto;

        const qb = this.activityRepository.createQueryBuilder('activity');

        if (customerId) qb.andWhere('activity.customerId = :customerId', { customerId });
        if (leadId) qb.andWhere('activity.leadId = :leadId', { leadId });
        if (agentId) qb.andWhere('activity.agentId = :agentId', { agentId });
        if (status) qb.andWhere('activity.status = :status', { status });
        if (priority) qb.andWhere('activity.priority = :priority', { priority });
        if (activityType) qb.andWhere('activity.activityType = :activityType', { activityType });

        if (myTasksOnly && currentUserId) {
            qb.andWhere('activity.assignedTo = :currentUserId', { currentUserId });
        } else if (assignedTo) {
            qb.andWhere('activity.assignedTo = :assignedTo', { assignedTo });
        }

        if (dueOnly) {
            qb.andWhere('activity.scheduledAt <= :now', { now: new Date() }).andWhere(
                'activity.status NOT IN (:...doneStatuses)',
                { doneStatuses: [ActivityStatus.COMPLETED, ActivityStatus.CANCELLED] },
            );
        }

        qb.orderBy('activity.scheduledAt', 'ASC').skip((page - 1) * limit).take(limit);

        const [data, total] = await qb.getManyAndCount();

        return {
            data,
            meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
        };
    }

    /**
     * Follow-ups / tasks due today or earlier, still open — for dashboard widgets.
     * Enriched with the customer/lead's display name so the widget doesn't need
     * to issue a separate lookup per row.
     */
    async getDueTasks(userId?: string) {
        const endOfToday = new Date();
        endOfToday.setHours(23, 59, 59, 999);

        const where: any = {
            scheduledAt: LessThanOrEqual(endOfToday),
        };
        if (userId) where.assignedTo = userId;

        const activities = await this.activityRepository.find({
            where,
            order: { scheduledAt: 'ASC' },
        });

        const openTasks = activities.filter(
            (a) => a.status !== ActivityStatus.COMPLETED && a.status !== ActivityStatus.CANCELLED,
        );

        const customerIds = [...new Set(openTasks.filter((a) => a.customerId).map((a) => a.customerId))];
        const leadIds = [...new Set(openTasks.filter((a) => a.leadId).map((a) => a.leadId))];

        const [customers, leads] = await Promise.all([
            customerIds.length
                ? this.customerRepository.find({ where: { id: In(customerIds) } })
                : Promise.resolve([]),
            leadIds.length ? this.leadRepository.find({ where: { id: In(leadIds) } }) : Promise.resolve([]),
        ]);

        const customerNames = new Map(customers.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]));
        const leadNames = new Map(leads.map((l) => [l.id, `${l.firstName} ${l.lastName || ''}`.trim()]));

        return openTasks.map((a) => ({
            ...a,
            customerName: a.customerId ? (customerNames.get(a.customerId) ?? null) : null,
            leadName: a.leadId ? (leadNames.get(a.leadId) ?? null) : null,
        }));
    }

    async findOne(id: string): Promise<Activity> {
        const activity = await this.activityRepository.findOne({ where: { id } });
        if (!activity) throw new NotFoundException('Activity not found');
        return activity;
    }

    async update(id: string, dto: UpdateActivityDto, userId?: string): Promise<Activity> {
        const activity = await this.findOne(id);
        const previousAssignee = activity.assignedTo;
        Object.assign(activity, {
            ...dto,
            scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : activity.scheduledAt,
        });
        const saved = await this.activityRepository.save(activity);
        // Only when it moves to someone new — editing a task must not e-mail the same person again.
        if (saved.assignedTo !== previousAssignee) void this.announceAssignment(saved, userId);
        return saved;
    }

    /** Bell notification + e-mail to the person a CRM task was assigned to. Best-effort: never fails the save. */
    private async announceAssignment(activity: Activity, actorId?: string): Promise<void> {
        try {
            const assigneeId = activity.assignedTo;
            if (!assigneeId || assigneeId === actorId) return;
            // A call / meeting logged after the fact is history, not something to do.
            if (activity.status === ActivityStatus.COMPLETED || activity.status === ActivityStatus.CANCELLED) return;

            const users = await this.userRepository.find({ where: { id: In(actorId ? [assigneeId, actorId] : [assigneeId]) } });
            const assignee = users.find((u) => u.id === assigneeId);
            if (!assignee) return;
            const nameOf = (u?: User) => [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim();
            const actorName = nameOf(users.find((u) => u.id === actorId)) || 'Someone';

            const link = activity.leadId
                ? `/crm/leads/${activity.leadId}`
                : activity.customerId
                  ? `/crm/customers/${activity.customerId}`
                  : activity.agentId
                    ? `/vendors/agents/${activity.agentId}`
                    : '/crm';
            const title = `${actorName} assigned you a task: ${activity.subject}`;

            sendTaskAssignmentEmails(this.notificationService, this.logger, {
                assignees: [{ id: assignee.id, name: nameOf(assignee), email: assignee.email }],
                actorId,
                actorName,
                subject: title,
                taskTitle: activity.subject,
                details: activity.description,
                dueDate: activity.scheduledAt
                    ? new Date(activity.scheduledAt).toLocaleString('en-GB', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: 'Asia/Kathmandu',
                      })
                    : null,
                link,
            });
            await this.notificationService.notifyUser({
                userId: assignee.id,
                type: 'crm_task_assigned',
                title,
                message: activity.description?.slice(0, 160) || undefined,
                link,
            });
        } catch (err) {
            this.logger.warn(`Assignment notice for activity ${activity.id} failed: ${(err as Error)?.message}`);
        }
    }

    async complete(id: string, dto: CompleteActivityDto): Promise<Activity> {
        const activity = await this.findOne(id);
        activity.status = ActivityStatus.COMPLETED;
        activity.completedAt = new Date();
        if (dto.outcome) activity.outcome = dto.outcome;
        return this.activityRepository.save(activity);
    }

    async remove(id: string): Promise<void> {
        const activity = await this.findOne(id);
        await this.activityRepository.remove(activity);
    }

    /** Combined chronological feed for a customer, lead, or agent — used by the timeline endpoint. */
    async getForEntity(type: 'customer' | 'lead' | 'agent', id: string) {
        const where =
            type === 'customer' ? { customerId: id } : type === 'lead' ? { leadId: id } : { agentId: id };
        return this.activityRepository.find({
            where,
            order: { createdAt: 'DESC' },
        });
    }
}