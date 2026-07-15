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
      fiscalYearId:      dto.fiscalYearId      ?? null,
      totalDays:         dto.numberOfDays,
      totalNights:       dto.numberOfDays > 0 ? dto.numberOfDays - 1 : 0,
      status:            dto.status            ?? 'draft',
      currency:          dto.currency          ?? 'NPR',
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

    if (query.fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: query.fiscalYearId });
    }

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

    const results = await qb.orderBy('it.created_at', 'DESC').getMany();
    return results.map((it) => this.normalizeTourLeaderFields(it));
  }

  async findOne(id: string): Promise<Itinerary> {
    const itinerary = await this.repo.findOne({ where: { id } });
    if (!itinerary) throw new NotFoundException(`Itinerary ${id} not found`);
    return this.normalizeTourLeaderFields(itinerary);
  }

  /** Ensures tourLeaderRooms/tourLeaderCount are never null on the API
   *  response so the frontend never has to special-case missing data
   *  (a stray null here is how "undefined" ends up rendered in the UI). */
  private normalizeTourLeaderFields(itinerary: Itinerary): Itinerary {
    itinerary.tourLeaderRooms = Array.isArray(itinerary.tourLeaderRooms)
      ? itinerary.tourLeaderRooms.filter(
          (r) => r && typeof r.capacity === 'number' && r.capacity > 0 &&
                 typeof r.quantity === 'number' && r.quantity > 0,
        )
      : [];
    itinerary.tourLeaderCount = itinerary.tourLeaderCount ?? 0;
    return itinerary;
  }

  async update(id: string, dto: UpdateItineraryDto): Promise<Itinerary> {
    const itinerary = await this.findOne(id);

    if (dto.numberOfDays !== undefined && dto.numberOfDays !== itinerary.numberOfDays) {
      const existingDays = itinerary.days ?? [];
      const newCount = dto.numberOfDays;

      if (newCount > existingDays.length) {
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
        existingDays.splice(newCount);
      }

      dto.days        = existingDays;
      dto.totalDays   = newCount;
      dto.totalNights = newCount > 0 ? newCount - 1 : 0;
    }

    Object.assign(itinerary, dto);
    const saved = await this.repo.save(itinerary);
    return this.normalizeTourLeaderFields(saved);
  }

  async savePlan(id: string, days: any[], agentOverride?: any): Promise<Itinerary> {
    const itinerary = await this.findOne(id);
    itinerary.days = days;
    if (agentOverride !== undefined) {
      itinerary.agentOverride = agentOverride;
    }
    return this.repo.save(itinerary);
  }

  async remove(id: string): Promise<void> {
    const itinerary = await this.findOne(id);
    await this.repo.softRemove(itinerary);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────────

  async stats(fiscalYearId?: string): Promise<{ status: string; count: number }[]> {
    let qb = this.repo
      .createQueryBuilder('it')
      .select('it.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('it.deleted_at IS NULL');

    if (fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: fiscalYearId });
    }

    const rows = await qb.groupBy('it.status').getRawMany();
    return rows.map(r => ({ status: r.status, count: Number(r.count) }));
  }

  // ── Import: copy records from another fiscal year ─────────────────────────────

  /**
   * Copies all itineraries from `sourceFiscalYearId` into `targetFiscalYearId`.
   * Each copy gets a fresh id, new timestamps, status reset to 'draft',
   * and its fiscalYearId set to the target.
   */
  async importFromFiscalYear(
    sourceFiscalYearId: string,
    targetFiscalYearId: string,
  ): Promise<{ imported: number }> {
    const sources = await this.repo.find({
      where: { fiscalYearId: sourceFiscalYearId },
      withDeleted: false,
    });

    if (sources.length === 0) return { imported: 0 };

    const copies = sources.map(src => this.repo.create({
      fiscalYearId:     targetFiscalYearId,
      title:            src.title,
      destination:      src.destination,
      numberOfDays:     src.numberOfDays,
      groupSize:        src.groupSize,
      hasGitFitPricing: src.hasGitFitPricing,
      gitFitType:       src.gitFitType,
      hasAgentPricing:  src.hasAgentPricing,
      hasMarkup:        src.hasMarkup,
      markupPercent:    src.markupPercent,
      startDate:        src.startDate,
      endDate:          src.endDate,
      totalDays:        src.totalDays,
      totalNights:      src.totalNights,
      status:           'draft',
      days:             src.days,
      reservations:     src.reservations,
      noteLists:        src.noteLists,
      untitledSections: src.untitledSections,
      agentOverride:    src.agentOverride,
      currency:         src.currency,
      notes:            src.notes,
      createdBy:        src.createdBy,
    }));

    await this.repo.save(copies);
    return { imported: copies.length };
  }
}