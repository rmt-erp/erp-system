import {
  Injectable, NotFoundException, BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Itinerary } from '../entities/itinerary.entity';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';

@Injectable()
export class ItineraryService {
  constructor(
    @InjectRepository(Itinerary)
    private readonly repo: Repository<Itinerary>,
  ) {}

  // ── CRUD ──────────────────────────────────────────────────────────────────────

  async create(dto: CreateItineraryDto): Promise<Itinerary> {
    // Auto-generate day stubs based on numberOfDays
    const generatedDays = dto.days ?? Array.from({ length: dto.numberOfDays }, (_, i) => ({
      dayNumber: i + 1,
      title: null,
      activities: [],
      notes: null,
      hotelSelections: [],
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
    }));

    const itinerary = this.repo.create({
      ...dto,
      totalDays:   dto.numberOfDays,
      totalNights: dto.numberOfDays > 0 ? dto.numberOfDays - 1 : 0,
      status:      dto.status      ?? 'draft',
      currency:    dto.currency    ?? 'NPR',
      days:              generatedDays,
      reservations:      dto.reservations      ?? [],
      noteLists:         dto.noteLists         ?? [],
      untitledSections:  dto.untitledSections  ?? [],
      agentOverride:     dto.agentOverride     ?? null,
    });

    return this.repo.save(itinerary);
  }

  async findAll(query: ItineraryQueryDto = {}): Promise<Itinerary[]> {
    let qb = this.repo.createQueryBuilder('it')
      .where('it.deleted_at IS NULL');

    if (query.status) {
      qb = qb.andWhere('it.status = :status', { status: query.status });
    }

    if (query.search) {
      qb = qb.andWhere(
        '(it.title ILIKE :q OR it.destination ILIKE :q)',
        { q: `%${query.search}%` },
      );
    }

    if (query.startDate) {
      qb = qb.andWhere('it.start_date >= :sd', { sd: query.startDate });
    }

    if (query.endDate) {
      qb = qb.andWhere('it.end_date <= :ed', { ed: query.endDate });
    }

    return qb.orderBy('it.created_at', 'DESC').getMany();
  }

  async findOne(id: string): Promise<Itinerary> {
    const itinerary = await this.repo.findOne({ where: { id } });
    if (!itinerary) throw new NotFoundException(`Itinerary ${id} not found`);
    return itinerary;
  }

  async update(id: string, dto: UpdateItineraryDto): Promise<Itinerary> {
    const itinerary = await this.findOne(id);

    // If numberOfDays changed, resize the days array
    if (dto.numberOfDays !== undefined && dto.numberOfDays !== itinerary.numberOfDays) {
      const existingDays = itinerary.days ?? [];
      const newCount = dto.numberOfDays;

      if (newCount > existingDays.length) {
        // Add new empty day stubs
        for (let i = existingDays.length + 1; i <= newCount; i++) {
          existingDays.push({
            dayNumber: i,
            title: null,
            activities: [],
            notes: null,
            hotelSelections: [],
            transportSelections: [],
            airlineSelections: [],
            guideSelections: [],
            permitSelections: [],
            activitySelections: [],
          });
        }
      } else {
        // Truncate (preserve existing days)
        existingDays.splice(newCount);
      }

      dto.days = existingDays;
      dto.totalDays   = newCount;
      dto.totalNights = newCount > 0 ? newCount - 1 : 0;
    }

    Object.assign(itinerary, dto);
    return this.repo.save(itinerary);
  }

  /**
   * Dedicated endpoint: save the full plan (days blob) without touching
   * the itinerary header fields. Avoids overwriting metadata on auto-save.
   */
  async savePlan(id: string, days: any[], agentOverride?: any): Promise<Itinerary> {
    const itinerary = await this.findOne(id);
    itinerary.days = days;
    if (agentOverride !== undefined) {
      itinerary.agentOverride = agentOverride;
    }
    return this.repo.save(itinerary);
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id); // ensure exists
    await this.repo.softDelete(id);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────────

  async stats(): Promise<{ status: string; count: number }[]> {
    const rows = await this.repo
      .createQueryBuilder('it')
      .select('it.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('it.deleted_at IS NULL')
      .groupBy('it.status')
      .getRawMany();

    return rows.map(r => ({ status: r.status, count: Number(r.count) }));
  }
}