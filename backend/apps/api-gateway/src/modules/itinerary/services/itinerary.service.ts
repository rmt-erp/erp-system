import {
  Injectable, NotFoundException, BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike, FindOptionsWhere } from 'typeorm';
import { Itinerary } from '../entities/itinerary.entity';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';
import { differenceInCalendarDays, parseISO } from 'date-fns';

@Injectable()
export class ItineraryService {
  constructor(
    @InjectRepository(Itinerary)
    private readonly repo: Repository<Itinerary>,
  ) {}

  // ── Helpers ────────────────────────────────────────────────────────────────

  private computeDaysNights(startDate: string, endDate: string) {
    const start = parseISO(startDate);
    const end   = parseISO(endDate);
    const nights = differenceInCalendarDays(end, start);
    if (nights < 0) throw new BadRequestException('endDate must be after startDate');
    return { totalDays: nights + 1, totalNights: nights };
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  async create(dto: CreateItineraryDto): Promise<Itinerary> {
    const { totalDays, totalNights } = this.computeDaysNights(dto.startDate, dto.endDate);

    const itinerary = this.repo.create({
      ...dto,
      totalDays:   dto.totalDays   ?? totalDays,
      totalNights: dto.totalNights ?? totalNights,
      status:      dto.status      ?? 'draft',
      currency:    dto.currency    ?? 'NPR',
      days:        dto.days        ?? [],
      reservations:      dto.reservations      ?? [],
      noteLists:         dto.noteLists         ?? [],
      untitledSections:  dto.untitledSections  ?? [],
    });

    return this.repo.save(itinerary);
  }

  async findAll(query: ItineraryQueryDto = {}): Promise<Itinerary[]> {
    const where: FindOptionsWhere<Itinerary> = {};

    if (query.status) {
      where.status = query.status as any;
    }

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

    // Recompute days/nights if dates changed
    const startDate = dto.startDate ?? itinerary.startDate;
    const endDate   = dto.endDate   ?? itinerary.endDate;

    if (dto.startDate || dto.endDate) {
      const computed = this.computeDaysNights(startDate, endDate);
      dto.totalDays   = dto.totalDays   ?? computed.totalDays;
      dto.totalNights = dto.totalNights ?? computed.totalNights;
    }

    Object.assign(itinerary, dto);
    return this.repo.save(itinerary);
  }

  async remove(id: string): Promise<void> {
    const itinerary = await this.findOne(id);
    await this.repo.softDelete(id);
  }

  // ── Stats ──────────────────────────────────────────────────────────────────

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