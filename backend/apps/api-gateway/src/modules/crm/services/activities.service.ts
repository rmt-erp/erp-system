import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import { Activity } from '../entities/activity.entity';
import { Customer } from '../entities/customer.entity';
import { Lead } from '../entities/lead.entity';
import {
    ActivityFilterDto,
    ActivityStatus,
    CompleteActivityDto,
    CreateActivityDto,
    UpdateActivityDto,
} from '../dto/activity.dto';

@Injectable()
export class ActivitiesService {
    constructor(
        @InjectRepository(Activity)
        private readonly activityRepository: Repository<Activity>,
        @InjectRepository(Customer)
        private readonly customerRepository: Repository<Customer>,
        @InjectRepository(Lead)
        private readonly leadRepository: Repository<Lead>,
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
        return this.activityRepository.save(activity);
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

    async update(id: string, dto: UpdateActivityDto): Promise<Activity> {
        const activity = await this.findOne(id);
        Object.assign(activity, {
            ...dto,
            scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : activity.scheduledAt,
        });
        return this.activityRepository.save(activity);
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