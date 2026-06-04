import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like, Between } from 'typeorm';
import { Lead, LeadStatus, LeadTemperature } from '../entities/lead.entity';
import { CreateLeadDto, UpdateLeadDto, LeadFilterDto } from '../dto/lead.dto';
import { generateSequenceNumber } from '@app/common';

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
            search,
            fromDate,
            toDate,
            page = 1,
            limit = 20
        } = filterDto;

        const queryBuilder = this.leadRepository.createQueryBuilder('lead');

        if (status) {
            queryBuilder.andWhere('lead.status = :status', { status });
        }

        if (temperature) {
            queryBuilder.andWhere('lead.temperature = :temperature', { temperature });
        }

        if (assignedTo) {
            queryBuilder.andWhere('lead.assignedTo = :assignedTo', { assignedTo });
        }

        if (source) {
            queryBuilder.andWhere('lead.source = :source', { source });
        }

        if (search) {
            queryBuilder.andWhere(
                '(lead.firstName ILIKE :search OR lead.lastName ILIKE :search OR lead.email ILIKE :search OR lead.phone ILIKE :search)',
                { search: `%${search}%` }
            );
        }

        if (fromDate && toDate) {
            queryBuilder.andWhere('lead.createdAt BETWEEN :fromDate AND :toDate', {
                fromDate,
                toDate,
            });
        }

        queryBuilder
            .orderBy('lead.createdAt', 'DESC')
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

        return { byStatus: stats, byTemperature: temperatureStats };
    }
}
