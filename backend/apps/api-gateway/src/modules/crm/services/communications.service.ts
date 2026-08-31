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

    /** Phase 4, item 1 — same shape as findByCustomer/findByLead, for the Agent 360 timeline. */
    async findByAgent(agentId: string, page = 1, limit = 20) {
        const [data, total] = await this.communicationRepository.findAndCount({
            where: { agentId },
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
        agentId?: string;
        duration: number;
        outcome: string;
        notes?: string;
        sentBy: string;
    }): Promise<Communication> {
        return this.create({
            customerId: data.customerId,
            leadId: data.leadId,
            agentId: data.agentId,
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
        agentId?: string;
        subject: string;
        message: string;
        templateId?: string;
        // Optional/nullable — the itinerary Plan page and booking "Send Email"
        // flows (see ItineraryService#sendPlanEmail, BookingsService#sendEmail)
        // call this automatically whenever a PDF goes out, and their sender
        // isn't always a known user (e.g. an unauthenticated/system call has
        // no id to attribute the send to). The Communication row itself
        // already stores sent_by as a nullable column, so this just relaxes
        // the method signature to match — no behavior change for the existing
        // manual "Log email" dialog, which always has a real user id.
        sentBy?: string | null;
    }): Promise<Communication> {
        return this.create({
            customerId: data.customerId,
            leadId: data.leadId,
            agentId: data.agentId,
            communicationType: CommunicationType.EMAIL,
            direction: CommunicationDirection.OUTBOUND,
            subject: data.subject,
            message: data.message,
            templateId: data.templateId,
            sentBy: data.sentBy ?? undefined,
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