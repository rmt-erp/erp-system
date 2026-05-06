import {
  Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Service, ServiceStatus, SERVICE_CODE_PREFIXES,
  AirlineV2, AirlineSectorV2,
} from '../entities/service.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateServiceDto, UpdateServiceDto, ServiceQueryDto } from '../dto/service.dto';

@Injectable()
export class ServiceService {
  constructor(
    @InjectRepository(Service)
    private readonly repo: Repository<Service>,

    @InjectRepository(VendorCategory)
    private readonly categoryRepo: Repository<VendorCategory>,

  ) {}

  // ── List ──────────────────────────────────────────────────────────────────────

  async list(query: ServiceQueryDto = {}): Promise<Service[]> {
    const qb = this.repo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.category', 'cat')
      .where('s.deleted_at IS NULL');

    if (query.categoryId) qb.andWhere('s.category_id = :categoryId', { categoryId: query.categoryId });
    if (query.status)     qb.andWhere('s.status = :status',          { status: query.status });
    if (query.search) {
      qb.andWhere('(s.name ILIKE :q OR s.code ILIKE :q)', { q: `%${query.search}%` });
    }

    return qb.orderBy('s.created_at', 'DESC').getMany();
  }

  // ── Stats ─────────────────────────────────────────────────────────────────────

  async stats(): Promise<{ categoryName: string; count: number }[]> {
    const rows = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .select('cat.name', 'categoryName')
      .addSelect('COUNT(s.id)', 'count')
      .where('s.deleted_at IS NULL')
      .groupBy('cat.name')
      .getRawMany();
    return rows.map(r => ({ categoryName: r.categoryName, count: Number(r.count) }));
  }

  // ── Find one ──────────────────────────────────────────────────────────────────

  async findOne(id: string): Promise<Service> {
    const svc = await this.repo.findOne({ where: { id }, relations: ['category'] });
    if (!svc) throw new NotFoundException(`Service ${id} not found`);
    return svc;
  }

  // ── Create ────────────────────────────────────────────────────────────────────

  async create(dto: CreateServiceDto): Promise<Service> {
    const category = await this.categoryRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) throw new NotFoundException('Category not found');

    const code = await this.generateCode(category.name);

    const entity = this.repo.create({
      ...dto,
      code,
      name:   dto.name?.trim() || `${SERVICE_CODE_PREFIXES[category.name] ?? 'SVC'}-${code}`,
      status: (dto.status ?? 'active') as ServiceStatus,
    });

    const saved = await this.repo.save(entity);
    return this.findOne(saved.id);
  }

  // ── Update ────────────────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateServiceDto): Promise<Service> {
    const existing = await this.findOne(id);
    Object.assign(existing, dto);
    const saved = await this.repo.save(existing);
    return this.findOne(saved.id);
  }

  // ── Remove ────────────────────────────────────────────────────────────────────

  async remove(id: string): Promise<void> {
    const existing = await this.findOne(id);
    await this.repo.softRemove(existing);
  }

  // ── Code generator ────────────────────────────────────────────────────────────

  private async generateCode(categoryName: string): Promise<string> {
    const prefix = SERVICE_CODE_PREFIXES[categoryName] ?? 'SVC';

    const base = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .where('cat.name = :name', { name: categoryName })
      .withDeleted()
      .getCount();

    let seq = base + 1;
    const MAX_TRIES = 200;

    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
      const exists    = await this.repo.findOne({ where: { code: candidate }, withDeleted: true });
      if (!exists) return candidate;
      seq++;
    }

    return `${prefix}-${Date.now()}`;
  }
}

// ── Pure helpers ──────────────────────────────────────────────────────────────

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calcSellingPrice(
  nett:             number,
  vatRatePct:       number,
  fuelSurchargePct: number,
  airportTaxPct:    number,
  isInternational:  boolean,
  usdRate?:         number,
): number {
  const vat      = roundTwo(nett * vatRatePct       / 100);
  const fuel     = roundTwo(nett * fuelSurchargePct / 100);
  const airport  = roundTwo(nett * airportTaxPct    / 100);
  const totalNpr = nett + vat + fuel + airport;

  if (isInternational && usdRate && usdRate > 0) {
    return Math.ceil(totalNpr / usdRate);
  }
  return roundTwo(totalNpr);
}