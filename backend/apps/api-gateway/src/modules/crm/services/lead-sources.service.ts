import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LeadSource } from '../entities/lead-source.entity';
import { CreateLeadSourceDto, UpdateLeadSourceDto } from '../dto/lead-source.dto';

@Injectable()
export class LeadSourcesService {
    constructor(
        @InjectRepository(LeadSource)
        private readonly repo: Repository<LeadSource>,
    ) { }

    findAll(): Promise<LeadSource[]> {
        return this.repo.find({ order: { sortOrder: 'ASC', name: 'ASC' } });
    }

    async findOne(id: string): Promise<LeadSource> {
        const row = await this.repo.findOne({ where: { id } });
        if (!row) throw new NotFoundException('Lead source not found');
        return row;
    }

    async create(dto: CreateLeadSourceDto): Promise<LeadSource> {
        if (dto.isAgentSource) {
            await this.clearExistingAgentFlag();
        }
        const row = this.repo.create({
            name: dto.name.trim(),
            isAgentSource: !!dto.isAgentSource,
            sortOrder: dto.sortOrder ?? (await this.repo.count()),
        });
        return this.repo.save(row);
    }

    async update(id: string, dto: UpdateLeadSourceDto): Promise<LeadSource> {
        const row = await this.findOne(id);
        if (dto.isAgentSource) {
            await this.clearExistingAgentFlag(id);
        }
        Object.assign(row, {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.isAgentSource !== undefined ? { isAgentSource: dto.isAgentSource } : {}),
            ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        });
        return this.repo.save(row);
    }

    async remove(id: string): Promise<{ success: true }> {
        const row = await this.findOne(id);
        if (row.isAgentSource) {
            throw new BadRequestException(
                'Cannot delete the Agent source. Reassign the "Agent" flag to another source first.',
            );
        }
        await this.repo.softDelete(id);
        return { success: true };
    }

    /** Ensures at most one row carries isAgentSource=true. */
    private async clearExistingAgentFlag(exceptId?: string): Promise<void> {
        const qb = this.repo.createQueryBuilder()
            .update(LeadSource)
            .set({ isAgentSource: false })
            .where('is_agent_source = true');
        if (exceptId) qb.andWhere('id != :exceptId', { exceptId });
        await qb.execute();
    }
}