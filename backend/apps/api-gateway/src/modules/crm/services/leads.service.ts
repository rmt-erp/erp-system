import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like, Between, In, IsNull } from 'typeorm';
import { Lead, LeadStatus, LeadTemperature, LeadSource } from '../entities/lead.entity';
import { LeadGuest } from '../entities/lead-guest.entity';
import { LeadSource as LeadSourceEntity } from '../entities/lead-source.entity';
import { Agent } from '../../inventory/entities/inventory.entity';
import { Itinerary } from '../../itinerary/entities/itinerary.entity';
import {
    CreateLeadDto,
    UpdateLeadDto,
    LeadFilterDto,
    BulkAssignDto,
    BulkTemperatureDto,
    BulkStatusDto,
} from '../dto/lead.dto';
import { SequenceService } from '@app/common';
import { NotificationService } from '@app/notification';

/** Splits a comma-separated query param into a de-duped, trimmed array. */
function splitCsv(value?: string): string[] | undefined {
    if (!value) return undefined;
    const parts = value.split(',').map((v) => v.trim()).filter(Boolean);
    return parts.length ? Array.from(new Set(parts)) : undefined;
}

/** Lightweight itinerary summary attached to a Lead response so the UI can
 *  render the linked itinerary card without a second round-trip. */
export interface LinkedItinerarySummary {
    id: string;
    title: string;
    destination: string | null;
    startDate: string | null;
    endDate: string | null;
    groupSize: number;
    status: string;
}

export type LeadWithItinerary = Lead & { itinerary?: LinkedItinerarySummary | null; guests?: LeadGuest[] };

@Injectable()
export class LeadsService {
    constructor(
        @InjectRepository(Lead)
        private readonly leadRepository: Repository<Lead>,
        // Read-only lookup, registered directly in CrmModule rather than
        // importing ItineraryModule — ItineraryModule already imports
        // CrmModule (to build itineraries from quotations), so importing it
        // back here would be circular. Same precedent as User/Booking
        // already registered in crm.module.ts.
        @InjectRepository(Itinerary)
        private readonly itineraryRepository: Repository<Itinerary>,
        // Read-only lookups for resolving the sourceName/agentName snapshots
        // stored on the lead (see Lead entity comments). Registered directly
        // in CrmModule rather than importing LeadSourcesModule/InventoryModule
        // — same no-circular-import precedent as Itinerary/Booking/User above.
        @InjectRepository(LeadSourceEntity)
        private readonly leadSourceRepository: Repository<LeadSourceEntity>,
        @InjectRepository(Agent)
        private readonly agentRepository: Repository<Agent>,
        // Per-guest pax details attached to a lead (Zoho-style "For each
        // guest" section on the Lead form) — a plain child table, replaced
        // wholesale on every create/update rather than diffed row-by-row.
        @InjectRepository(LeadGuest)
        private readonly leadGuestRepository: Repository<LeadGuest>,
        // Phase 3, item 2: "lead assigned to you" — reuses the same
        // NotificationService the schedulers use, not a new pipeline.
        private readonly notificationService: NotificationService,
        // Fix: this used to call the standalone `generateSequenceNumber()`
        // helper, which is an in-memory fallback whose counter resets to 0
        // on every process restart (every hot-reload in dev, every deploy
        // in prod). That caused it to re-mint an already-used lead_number
        // after any restart, tripping the unique constraint on
        // leads.lead_number with a 409. SequenceService is backed by a real
        // Postgres sequence (see sequence.service.ts) — persistent across
        // restarts and safe under concurrent requests — and is already
        // provided globally by CommonModule, so no module wiring needed.
        private readonly sequenceService: SequenceService,
    ) { }

    /**
     * Replaces all guests on `leadId` with `guests` (delete-then-insert —
     * simplest correct semantics for a small, form-edited list like this,
     * and matches the DTO's documented "replaces any existing guests"
     * behavior). No-op when `guests` is undefined (field wasn't sent).
     */
    private async saveGuests(leadId: string, guests?: CreateLeadDto['guests']): Promise<void> {
        if (guests === undefined) return;
        await this.leadGuestRepository.delete({ leadId });
        if (!guests.length) return;
        const rows = guests.map((g, index) =>
            this.leadGuestRepository.create({ ...g, leadId, sortOrder: index } as Partial<LeadGuest>),
        );
        await this.leadGuestRepository.save(rows);
    }

    private async attachGuests(lead: LeadWithItinerary): Promise<LeadWithItinerary> {
        lead.guests = await this.leadGuestRepository.find({
            where: { leadId: lead.id },
            order: { sortOrder: 'ASC' },
        });
        return lead;
    }

    async create(createLeadDto: CreateLeadDto, userId?: string): Promise<LeadWithItinerary> {
        const leadNumber = await this.sequenceService.getNextSequence('LD');
        const { itineraryId, guests, ...rest } = createLeadDto;

        const lead = this.leadRepository.create({
            ...rest,
            leadNumber,
            createdBy: userId,
        });

        await this.resolveSourceAndAgent(lead);
        let saved = await this.leadRepository.save(lead);
        await this.saveGuests(saved.id, guests);

        let itinerary: Itinerary | null = null;
        if (itineraryId) {
            itinerary = await this.linkItinerary(saved, itineraryId);
        }

        if (saved.assignedTo) await this.notifyAssigned(saved);
        return this.attachGuests(this.attachItinerary(saved, itinerary));
    }

    /**
     * Resolves `sourceId`/`agentId` on `lead` into their denormalized
     * `sourceName`/`agentName` snapshots, and — for backward compatibility
     * with the old fixed-enum filters/badges — best-effort maps the picked
     * source's name onto the legacy `source` enum column (falling back to
     * OTHER when the name doesn't match one of the fixed enum values).
     * Mutates `lead` in place; caller is responsible for saving it.
     */
    private async resolveSourceAndAgent(lead: Lead): Promise<void> {
        if (lead.sourceId) {
            const source = await this.leadSourceRepository.findOne({ where: { id: lead.sourceId } });
            if (!source) {
                throw new NotFoundException(`Lead source with ID ${lead.sourceId} not found`);
            }
            lead.sourceName = source.name;
            const legacyMatch = Object.values(LeadSource).find(
                (v) => v.toLowerCase() === source.name.trim().toLowerCase().replace(/[\s-]+/g, '_'),
            );
            lead.source = (legacyMatch as LeadSource) ?? LeadSource.OTHER;

            if (!source.isAgentSource) {
                // Source changed away from "Agent" — clear any previously
                // selected agent so the UI doesn't show a stale picker.
                lead.agentId = null;
                lead.agentName = null;
            }
        }

        if (lead.agentId) {
            const agent = await this.agentRepository.findOne({ where: { id: lead.agentId } });
            if (!agent) {
                throw new NotFoundException(`Agent with ID ${lead.agentId} not found`);
            }
            lead.agentName = agent.name;
        }
    }

    /**
     * Links `lead` to `itineraryId`, denormalizing destination/package/
     * travel-date fields from the itinerary onto the lead (replacing the
     * old free-text "Travel Inquiry" fields on the create/edit form) and
     * writing the reverse link (Itinerary.leadId + customerName) so the
     * itinerary's own "Linked CRM record" trail stays accurate too.
     */
    private async linkItinerary(lead: Lead, itineraryId: string): Promise<Itinerary> {
        const itinerary = await this.itineraryRepository.findOne({ where: { id: itineraryId } });
        if (!itinerary) {
            throw new NotFoundException(`Itinerary with ID ${itineraryId} not found`);
        }

        lead.itineraryId = itinerary.id;
        lead.destination = itinerary.destination ?? lead.destination;
        lead.packageInterest = itinerary.title;
        lead.travelDateFrom = (itinerary.startDate as any) ?? lead.travelDateFrom;
        lead.travelDateTo = (itinerary.endDate as any) ?? lead.travelDateTo;
        await this.leadRepository.save(lead);

        // Reverse link — only overwrite if this itinerary isn't already
        // pointed at a different lead/customer, so linking never steals an
        // itinerary that's already the record of truth for someone else.
        if (!itinerary.leadId && !itinerary.customerId) {
            itinerary.leadId = lead.id;
            itinerary.customerName = `${lead.firstName} ${lead.lastName ?? ''}`.trim();
            await this.itineraryRepository.save(itinerary);
        } else if (itinerary.leadId !== lead.id) {
            throw new BadRequestException(
                'This itinerary is already linked to another lead or customer. Pick a different one, or unlink it there first.',
            );
        }

        return itinerary;
    }

    private async unlinkItinerary(lead: Lead): Promise<void> {
        if (!lead.itineraryId) return;
        const itinerary = await this.itineraryRepository.findOne({ where: { id: lead.itineraryId } });
        if (itinerary && itinerary.leadId === lead.id) {
            itinerary.leadId = null;
            await this.itineraryRepository.save(itinerary);
        }
        lead.itineraryId = null;
        lead.destination = null as any;
        lead.packageInterest = null as any;
        lead.travelDateFrom = null as any;
        lead.travelDateTo = null as any;
    }

    private attachItinerary(lead: Lead, preloaded?: Itinerary | null): LeadWithItinerary {
        const result: LeadWithItinerary = lead;
        if (preloaded) {
            result.itinerary = {
                id: preloaded.id,
                title: preloaded.title,
                destination: preloaded.destination,
                startDate: preloaded.startDate,
                endDate: preloaded.endDate,
                groupSize: preloaded.groupSize,
                status: preloaded.status,
            };
        } else if (!lead.itineraryId) {
            result.itinerary = null;
        }
        return result;
    }

    /** Bulk-attaches linked-itinerary summaries to a page of leads in one query, for the list/table view. */
    private async attachItinerariesToMany(leads: Lead[]): Promise<LeadWithItinerary[]> {
        const ids = Array.from(new Set(leads.map((l) => l.itineraryId).filter((id): id is string => !!id)));
        if (!ids.length) return leads.map((l) => this.attachItinerary(l, null));

        const itineraries = await this.itineraryRepository.find({ where: { id: In(ids) } });
        const byId = new Map(itineraries.map((it) => [it.id, it]));
        return leads.map((l) => this.attachItinerary(l, l.itineraryId ? byId.get(l.itineraryId) ?? null : null));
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
        const dataWithItinerary = await this.attachItinerariesToMany(data);

        return {
            data: dataWithItinerary,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    async findOne(id: string): Promise<LeadWithItinerary> {
        const lead = await this.leadRepository.findOne({ where: { id } });
        if (!lead) {
            throw new NotFoundException(`Lead with ID ${id} not found`);
        }
        const itinerary = lead.itineraryId
            ? await this.itineraryRepository.findOne({ where: { id: lead.itineraryId } })
            : null;
        return this.attachGuests(this.attachItinerary(lead, itinerary));
    }

    async update(id: string, updateLeadDto: UpdateLeadDto): Promise<LeadWithItinerary> {
        const lead = await this.leadRepository.findOne({ where: { id } });
        if (!lead) {
            throw new NotFoundException(`Lead with ID ${id} not found`);
        }
        const wasAssignedTo = lead.assignedTo;
        const { itineraryId, unlinkItinerary, guests, ...rest } = updateLeadDto;
        Object.assign(lead, rest);

        if (rest.sourceId !== undefined || rest.agentId !== undefined) {
            await this.resolveSourceAndAgent(lead);
        }

        let itinerary: Itinerary | null = null;
        if (unlinkItinerary) {
            await this.unlinkItinerary(lead);
        } else if (itineraryId && itineraryId !== lead.itineraryId) {
            if (lead.itineraryId) await this.unlinkItinerary(lead);
            itinerary = await this.linkItinerary(lead, itineraryId);
        } else if (lead.itineraryId) {
            itinerary = await this.itineraryRepository.findOne({ where: { id: lead.itineraryId } });
        }

        const saved = await this.leadRepository.save(lead);
        await this.saveGuests(saved.id, guests);
        if (saved.assignedTo && saved.assignedTo !== wasAssignedTo) await this.notifyAssigned(saved);
        return this.attachGuests(this.attachItinerary(saved, itinerary));
    }

    async remove(id: string): Promise<void> {
        const lead = await this.leadRepository.findOne({ where: { id } });
        if (!lead) throw new NotFoundException(`Lead with ID ${id} not found`);
        if (lead.itineraryId) {
            await this.itineraryRepository.update({ id: lead.itineraryId, leadId: lead.id }, { leadId: null });
        }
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
        const saved = await this.leadRepository.save(lead);
        await this.notifyAssigned(saved);
        return saved;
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
        if (result.affected) {
            // One digest notification rather than one per lead — a bulk
            // assign of 20 leads shouldn't flood the rep's feed.
            await this.notificationService.notifyUser({
                userId: dto.assignedTo,
                type: 'lead_assigned',
                title: `${result.affected} lead${result.affected === 1 ? '' : 's'} assigned to you`,
                link: '/crm/leads?assignedTo=' + dto.assignedTo,
            });
        }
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

    // ── Notifications (Phase 3, item 2) ────────────────────────────────────

    private async notifyAssigned(lead: Lead): Promise<void> {
        if (!lead.assignedTo) return;
        await this.notificationService.notifyUser({
            userId: lead.assignedTo,
            type: 'lead_assigned',
            title: `Lead assigned to you: ${lead.firstName} ${lead.lastName ?? ''}`.trim(),
            message: lead.destination ? `${lead.leadNumber} · ${lead.destination}` : lead.leadNumber,
            link: `/crm/leads?openLead=${lead.id}`,
        });
    }
}