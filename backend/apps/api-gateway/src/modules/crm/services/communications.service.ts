import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Communication, CommunicationType, CommunicationDirection } from '../entities/communication.entity';

@Injectable()
export class CommunicationsService {
    constructor(
        @InjectRepository(Communication)
        private readonly communicationRepository: Repository<Communication>,
    ) { }

    async create(data: Partial<Communication>): Promise<Communication> {
        const communication = this.communicationRepository.create(data);
        return this.communicationRepository.save(communication);
    }

    async findByCustomer(customerId: string, page = 1, limit = 20) {
        const [data, total] = await this.communicationRepository.findAndCount({
            where: { customerId },
            order: { createdAt: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
        });

        return {
            data,
            meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
        };
    }

    async findByLead(leadId: string, page = 1, limit = 20) {
        const [data, total] = await this.communicationRepository.findAndCount({
            where: { leadId },
            order: { createdAt: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
        });

        return {
            data,
            meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
        };
    }

    async logCall(data: {
        customerId?: string;
        leadId?: string;
        duration: number;
        outcome: string;
        notes?: string;
        sentBy: string;
    }): Promise<Communication> {
        return this.create({
            customerId: data.customerId,
            leadId: data.leadId,
            communicationType: CommunicationType.CALL,
            direction: CommunicationDirection.OUTBOUND,
            callDuration: data.duration,
            callOutcome: data.outcome,
            message: data.notes,
            sentBy: data.sentBy,
            sentAt: new Date(),
        });
    }

    async logEmail(data: {
        customerId?: string;
        leadId?: string;
        subject: string;
        message: string;
        templateId?: string;
        sentBy: string;
    }): Promise<Communication> {
        return this.create({
            customerId: data.customerId,
            leadId: data.leadId,
            communicationType: CommunicationType.EMAIL,
            direction: CommunicationDirection.OUTBOUND,
            subject: data.subject,
            message: data.message,
            templateId: data.templateId,
            sentBy: data.sentBy,
            sentAt: new Date(),
        });
    }

    async markAsOpened(id: string): Promise<Communication | null> {
        const communication = await this.communicationRepository.findOne({ where: { id } });
        if (communication) {
            communication.openedAt = new Date();
            return this.communicationRepository.save(communication);
        }
        return null;
    }
}
