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

  async recalculateByInventorySector(
    inventorySectorId: string,
    updatedRates: {
      baseFareRate:      number;
      fuelSurchargeRate: number;
      airportRate:       number;
    },
    vatRate: number,
  ): Promise<{ updated: number }> {
    // Find all active airline services
    const allAirline = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .where('s.deleted_at IS NULL')
      .andWhere("cat.name = 'Airline'")
      .getMany();

    // Filter to those that contain this inventorySectorId in their airlineV2.sectors
    const affected = allAirline.filter(svc => {
      const av2 = (svc as any).airlineV2 as AirlineV2 | null;
      return av2?.sectors?.some(sec => sec.inventorySectorId === inventorySectorId);
    });

    if (affected.length === 0) return { updated: 0 };

    let updated = 0;

    for (const svc of affected) {
      const av2 = (svc as any).airlineV2 as AirlineV2;
      const markupPct = av2.markupPct ?? 0;

      const newSectors: AirlineSectorV2[] = av2.sectors.map(sec => {
        if (sec.inventorySectorId !== inventorySectorId) return sec;

        // Update rate snapshots from inventory
        const base     = updatedRates.baseFareRate;
        const fuel     = updatedRates.fuelSurchargeRate;
        const airport  = updatedRates.airportRate;
        const isIntl   = sec.routeType === 'international';

        const vatOnBase = r2(base * vatRate / 100);
        const vatOnFuel = r2(fuel * vatRate / 100);

        const sellingNPR = r2(base + vatOnBase + fuel + vatOnFuel + airport);
        const usdRate    = sec.vatRateSnapshot > 0 ? null : null; // usdRate not stored on sector
        // We use existing selling USD ratio if available, or skip USD recalc without usdRate
        // USD rate must come from caller — see recalculateAllAirline pattern
        const sellingUSD = 0; // caller should pass usdRate; see recalculateBySector endpoint

        const commissionDeduction  = r2(base * markupPct / 100);
        const commissionSellingNPR = r2(sellingNPR - commissionDeduction);

        return {
          ...sec,
          baseFareRate:         base,
          fuelSurchargeRate:    fuel,
          airportTaxRate:       airport,
          vatRateSnapshot:      vatRate,
          economySellingNPR:    sellingNPR,
          businessSellingNPR:   sellingNPR,
          commissionSellingNPR,
        };
      });

      (svc as any).airlineV2 = { ...av2, sectors: newSectors };
      await this.repo.save(svc);
      updated++;
    }

    return { updated };
  }

  async recalculateByInventorySectorWithUsd(
    inventorySectorId: string,
    updatedRates: {
      baseFareRate:      number;
      fuelSurchargeRate: number;
      airportRate:       number;
    },
    vatRate: number,
    usdRate: number | null,
  ): Promise<{ updated: number }> {
    const effectiveVat = vatRate > 0 ? vatRate : 13;

    const allAirline = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .where('s.deleted_at IS NULL')
      .andWhere("cat.name = 'Airline'")
      .getMany();

    const affected = allAirline.filter(svc =>
      svc.airlineV2?.sectors?.some(sec => sec.inventorySectorId === inventorySectorId),
    );

    if (affected.length === 0) return { updated: 0 };

    for (const svc of affected) {
      const av2       = svc.airlineV2!;
      const markupPct = av2.markupPct ?? 0;

      const newSectors: AirlineSectorV2[] = av2.sectors.map(sec => {
        if (sec.inventorySectorId !== inventorySectorId) return sec;

        const base    = updatedRates.baseFareRate;
        const fuel    = updatedRates.fuelSurchargeRate;
        const airport = updatedRates.airportRate;

        // base + vat(base) + fuel + vat(fuel) + airport
        const vatOnBase  = r2(base * effectiveVat / 100);
        const vatOnFuel  = r2(fuel * effectiveVat / 100);
        const sellingNPR = r2(base + vatOnBase + fuel + vatOnFuel + airport);

        // Always convert to USD with math.ceil regardless of route type
        const sellingUSD = usdRate && usdRate > 0
          ? Math.ceil(sellingNPR / usdRate)
          : 0;

        const commissionDeduction  = r2(base * markupPct / 100);
        const commissionSellingNPR = r2(sellingNPR - commissionDeduction);
        const commissionSellingUSD = usdRate && usdRate > 0
          ? Math.ceil(commissionSellingNPR / usdRate)
          : 0;

        return {
          ...sec,
          baseFareRate:         base,
          fuelSurchargeRate:    fuel,
          airportTaxRate:       airport,
          vatRateSnapshot:      effectiveVat,
          currency:             'USD',
          economySellingNPR:    sellingNPR,
          economySellingUSD:    sellingUSD,
          businessSellingNPR:   sellingNPR,
          businessSellingUSD:   sellingUSD,
          commissionSellingNPR,
          commissionSellingUSD,
        };
      });

      svc.airlineV2 = { ...av2, sectors: newSectors };
      await this.repo.save(svc);
    }

    return { updated: affected.length };
  }

  async recalculateAllAirline(
    payload: { vatRate: number; usdRate?: number | null },
  ): Promise<{ updated: number }> {
    const effectiveVat = payload.vatRate > 0 ? payload.vatRate : 13;
    const usdRate      = payload.usdRate ?? null;

    const allAirline = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .where('s.deleted_at IS NULL')
      .andWhere("cat.name = 'Airline'")
      .getMany();

    const withV2 = allAirline.filter(svc => svc.airlineV2?.sectors?.length);
    if (withV2.length === 0) return { updated: 0 };

    for (const svc of withV2) {
      const av2       = svc.airlineV2!;
      const markupPct = av2.markupPct ?? 0;

      const newSectors: AirlineSectorV2[] = av2.sectors.map(sec => {
        const base    = sec.baseFareRate;
        const fuel    = sec.fuelSurchargeRate;
        const airport = sec.airportTaxRate;

        // base + vat(base) + fuel + vat(fuel) + airport
        const vatOnBase  = r2(base * effectiveVat / 100);
        const vatOnFuel  = r2(fuel * effectiveVat / 100);
        const sellingNPR = r2(base + vatOnBase + fuel + vatOnFuel + airport);

        // Always convert to USD with math.ceil regardless of route type
        const sellingUSD = usdRate && usdRate > 0
          ? Math.ceil(sellingNPR / usdRate)
          : 0;

        const commissionDeduction  = r2(base * markupPct / 100);
        const commissionSellingNPR = r2(sellingNPR - commissionDeduction);
        const commissionSellingUSD = usdRate && usdRate > 0
          ? Math.ceil(commissionSellingNPR / usdRate)
          : 0;

        return {
          ...sec,
          vatRateSnapshot:      effectiveVat,
          currency:             'USD',
          economySellingNPR:    sellingNPR,
          economySellingUSD:    sellingUSD,
          businessSellingNPR:   sellingNPR,
          businessSellingUSD:   sellingUSD,
          commissionSellingNPR,
          commissionSellingUSD,
        };
      });

      svc.airlineV2 = { ...av2, sectors: newSectors, vatRate: effectiveVat };
      await this.repo.save(svc);
    }

    return { updated: withV2.length };
  }

  
}

// ── Pure helpers ──────────────────────────────────────────────────────────────

function r2(n: number): number { return Math.round(n * 100) / 100; }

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