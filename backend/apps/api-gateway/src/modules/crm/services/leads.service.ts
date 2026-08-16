import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like, Between, In, IsNull } from 'typeorm';
import { Lead, LeadStatus, LeadTemperature, LeadSource } from '../entities/lead.entity';
import {
    CreateLeadDto,
    UpdateLeadDto,
    LeadFilterDto,
    BulkAssignDto,
    BulkTemperatureDto,
    BulkStatusDto,
} from '../dto/lead.dto';
import { generateSequenceNumber } from '@app/common';

/** Splits a comma-separated query param into a de-duped, trimmed array. */
function splitCsv(value?: string): string[] | undefined {
    if (!value) return undefined;
    const parts = value.split(',').map((v) => v.trim()).filter(Boolean);
    return parts.length ? Array.from(new Set(parts)) : undefined;
}

@Injectable()
export class LeadsService {
    constructor(
        @InjectRepository(Lead)
        private readonly leadRepository: Repository<Lead>,
    ) { }

    async create(createLeadDto: CreateLeadDto, userId?: string): Promise<Lead> {
        const leadNumber = await generateSequenceNumber('LD');

        const lead = this.leadRepository.create({
            ...createLeadDto,
            leadNumber,
            createdBy: userId,
        });

        return this.leadRepository.save(lead);
    }

    async findAll(filterDto: LeadFilterDto) {
        const {
            status,
            temperature,
            assignedTo,
            source,
            statuses,
            temperatures,
            sources,
            unassigned,
            followUp,
            search,
            fromDate,
            toDate,
            sortBy = 'createdAt',
            sortOrder = 'DESC',
            page = 1,
            limit = 20,
        } = filterDto;

        const queryBuilder = this.leadRepository.createQueryBuilder('lead');

        // Multi-select filters (Zoho-style sidebar) take precedence over the
        // single-value ones, which are kept for backward compatibility.
        const statusList = splitCsv(statuses);
        const temperatureList = splitCsv(temperatures);
        const sourceList = splitCsv(sources);

        if (statusList) {
            queryBuilder.andWhere('lead.status IN (:...statusList)', { statusList });
        } else if (status) {
            queryBuilder.andWhere('lead.status = :status', { status });
        }

        if (temperatureList) {
            queryBuilder.andWhere('lead.temperature IN (:...temperatureList)', { temperatureList });
        } else if (temperature) {
            queryBuilder.andWhere('lead.temperature = :temperature', { temperature });
        }

        if (sourceList) {
            queryBuilder.andWhere('lead.source IN (:...sourceList)', { sourceList });
        } else if (source) {
            queryBuilder.andWhere('lead.source = :source', { source });
        }

        if (unassigned) {
            queryBuilder.andWhere('lead.assignedTo IS NULL');
        } else if (assignedTo) {
            queryBuilder.andWhere('lead.assignedTo = :assignedTo', { assignedTo });
        }

        if (followUp) {
            const startOfToday = new Date();
            startOfToday.setHours(0, 0, 0, 0);
            const endOfToday = new Date();
            endOfToday.setHours(23, 59, 59, 999);
            const endOfWeek = new Date(startOfToday);
            endOfWeek.setDate(endOfWeek.getDate() + 7);

            if (followUp === 'overdue') {
                queryBuilder.andWhere('lead.nextFollowUpDate < :startOfToday', { startOfToday });
            } else if (followUp === 'today') {
                queryBuilder.andWhere('lead.nextFollowUpDate BETWEEN :startOfToday AND :endOfToday', {
                    startOfToday,
                    endOfToday,
                });
            } else if (followUp === 'this_week') {
                queryBuilder.andWhere('lead.nextFollowUpDate BETWEEN :startOfToday AND :endOfWeek', {
                    startOfToday,
                    endOfWeek,
                });
            } else if (followUp === 'no_followup') {
                queryBuilder.andWhere('lead.nextFollowUpDate IS NULL');
            }
        }

        if (search) {
            queryBuilder.andWhere(
                '(lead.firstName ILIKE :search OR lead.lastName ILIKE :search OR lead.email ILIKE :search OR lead.phone ILIKE :search OR lead.leadNumber ILIKE :search OR lead.destination ILIKE :search)',
                { search: `%${search}%` }
            );
        }

        if (fromDate && toDate) {
            queryBuilder.andWhere('lead.createdAt BETWEEN :fromDate AND :toDate', {
                fromDate,
                toDate,
            });
        }

        const sortColumn = ['createdAt', 'nextFollowUpDate', 'updatedAt', 'firstName'].includes(sortBy)
            ? sortBy
            : 'createdAt';

        queryBuilder
            .orderBy(`lead.${sortColumn}`, sortOrder === 'ASC' ? 'ASC' : 'DESC')
            .skip((page - 1) * limit)
            .take(limit);

        const [data, total] = await queryBuilder.getManyAndCount();

        return {
            data,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    async findOne(id: string): Promise<Lead> {
        const lead = await this.leadRepository.findOne({ where: { id } });
        if (!lead) {
            throw new NotFoundException(`Lead with ID ${id} not found`);
        }
        return lead;
    }

    async update(id: string, updateLeadDto: UpdateLeadDto): Promise<Lead> {
        const lead = await this.findOne(id);
        Object.assign(lead, updateLeadDto);
        return this.leadRepository.save(lead);
    }

    async remove(id: string): Promise<void> {
        const lead = await this.findOne(id);
        await this.leadRepository.remove(lead);
    }

    async updateStatus(id: string, status: LeadStatus, reason?: string): Promise<Lead> {
        const lead = await this.findOne(id);
        lead.status = status;

        if (status === LeadStatus.LOST && reason) {
            lead.lostReason = reason;
            lead.lostAt = new Date();
        }

        return this.leadRepository.save(lead);
    }

    async assignLead(id: string, assignedTo: string): Promise<Lead> {
        const lead = await this.findOne(id);
        lead.assignedTo = assignedTo;
        lead.assignedAt = new Date();
        return this.leadRepository.save(lead);
    }

    async convertToCustomer(id: string, customerId: string): Promise<Lead> {
        const lead = await this.findOne(id);
        lead.status = LeadStatus.WON;
        lead.convertedToCustomerId = customerId;
        lead.convertedAt = new Date();
        return this.leadRepository.save(lead);
    }

    async getLeadStats() {
        const stats = await this.leadRepository
            .createQueryBuilder('lead')
            .select('lead.status', 'status')
            .addSelect('COUNT(*)', 'count')
            .groupBy('lead.status')
            .getRawMany();

        const temperatureStats = await this.leadRepository
            .createQueryBuilder('lead')
            .select('lead.temperature', 'temperature')
            .addSelect('COUNT(*)', 'count')
            .groupBy('lead.temperature')
            .getRawMany();

        const sourceStats = await this.leadRepository
            .createQueryBuilder('lead')
            .select('lead.source', 'source')
            .addSelect('COUNT(*)', 'count')
            .groupBy('lead.source')
            .getRawMany();

        const total = await this.leadRepository.count();
        const won = await this.leadRepository.count({ where: { status: LeadStatus.WON } });
        const lost = await this.leadRepository.count({ where: { status: LeadStatus.LOST } });
        const unassigned = await this.leadRepository.count({ where: { assignedTo: IsNull() } });

        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const overdueFollowUps = await this.leadRepository
            .createQueryBuilder('lead')
            .where('lead.nextFollowUpDate < :startOfToday', { startOfToday })
            .getCount();

        return {
            total,
            won,
            lost,
            unassigned,
            overdueFollowUps,
            conversionRate: total > 0 ? Number(((won / total) * 100).toFixed(1)) : 0,
            byStatus: stats,
            byTemperature: temperatureStats,
            bySource: sourceStats,
        };
    }

    // ── Bulk actions (Zoho-style multi-select toolbar) ────────────────────────

    async bulkAssign(dto: BulkAssignDto): Promise<{ updated: number }> {
        const result = await this.leadRepository
            .createQueryBuilder()
            .update(Lead)
            .set({ assignedTo: dto.assignedTo, assignedAt: new Date() })
            .where('id IN (:...ids)', { ids: dto.ids })
            .execute();
        return { updated: result.affected ?? 0 };
    }

    async bulkUpdateTemperature(dto: BulkTemperatureDto): Promise<{ updated: number }> {
        const result = await this.leadRepository
            .createQueryBuilder()
            .update(Lead)
            .set({ temperature: dto.temperature })
            .where('id IN (:...ids)', { ids: dto.ids })
            .execute();
        return { updated: result.affected ?? 0 };
    }

    async bulkUpdateStatus(dto: BulkStatusDto): Promise<{ updated: number }> {
        const result = await this.leadRepository
            .createQueryBuilder()
            .update(Lead)
            .set({ status: dto.status })
            .where('id IN (:...ids)', { ids: dto.ids })
            .execute();
        return { updated: result.affected ?? 0 };
    }

    async bulkRemove(ids: string[]): Promise<{ deleted: number }> {
        const result = await this.leadRepository
            .createQueryBuilder()
            .delete()
            .from(Lead)
            .where('id IN (:...ids)', { ids })
            .execute();
        return { deleted: result.affected ?? 0 };
    }
}