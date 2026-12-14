import {
  Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Service, ServiceStatus, SERVICE_CODE_PREFIXES,
  AirlineV2, AirlineSectorV2,
} from '../entities/service.entity';
import { ServiceHistory } from '../entities/service-history.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateServiceDto, UpdateServiceDto, ServiceQueryDto } from '../dto/service.dto';

@Injectable()
export class ServiceService {
  constructor(
    @InjectRepository(Service)
    private readonly repo: Repository<Service>,

    @InjectRepository(VendorCategory)
    private readonly categoryRepo: Repository<VendorCategory>,

    @InjectRepository(ServiceHistory)
    private readonly historyRepo: Repository<ServiceHistory>,
  ) {}

  // ── List ──────────────────────────────────────────────────────────────────────

  async list(query: ServiceQueryDto = {}): Promise<{ data: Service[]; total: number; page: number; limit: number }> {
    const page  = Math.max(1, query.page  ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));

    // ── Step 1: paginate IDs only (no join) ──────────────────────────────────
    // TypeORM has a known bug where .skip()/.take() combined with
    // leftJoinAndSelect generates a broken subquery for ORDER BY.
    // Fix: first select paginated IDs from a plain query, then fetch
    // the full entities with relations in a second IN-query.
    const idQb = this.repo
      .createQueryBuilder('s')
      .select('s.id', 'id')
      .where('s.deleted_at IS NULL')
      .offset((page - 1) * limit)
      .limit(limit);

    // Ordering is applied in the paginated ID query so it stays correct across pages.
    if (query.sort === 'name') {
      idQb.orderBy('LOWER(s.name)', 'ASC').addOrderBy('s.created_at', 'DESC');
    } else {
      idQb.orderBy('s.created_at', 'DESC');
    }

    if (query.fiscalYearId) idQb.andWhere('s.fiscal_year_id = :fyId',       { fyId: query.fiscalYearId });
    if (query.categoryId)   idQb.andWhere('s.category_id = :categoryId',    { categoryId: query.categoryId });
    if (query.partnerGroupId) idQb.andWhere('s.partner_group_id = :partnerGroupId', { partnerGroupId: query.partnerGroupId });
    // International airline services are never attached to a partner group
    // (partnerGroupId is null on those rows), so they must be located by
    // the airlineType stored on the airline_v2 jsonb column instead.
    if (query.airlineType) idQb.andWhere("s.airline_v2 ->> 'airlineType' = :airlineType", { airlineType: query.airlineType });
    if (query.status)       idQb.andWhere('s.status = :status',             { status: query.status });
    if (query.search) {
      idQb.andWhere('(s.name ILIKE :q OR s.code ILIKE :q)', { q: `%${query.search}%` });
    }

    // ── Step 2: count total (reuse same filters) ─────────────────────────────
    const countQb = this.repo
      .createQueryBuilder('s')
      .where('s.deleted_at IS NULL');

    if (query.fiscalYearId) countQb.andWhere('s.fiscal_year_id = :fyId',    { fyId: query.fiscalYearId });
    if (query.categoryId)   countQb.andWhere('s.category_id = :categoryId', { categoryId: query.categoryId });
    if (query.partnerGroupId) countQb.andWhere('s.partner_group_id = :partnerGroupId', { partnerGroupId: query.partnerGroupId });
    if (query.airlineType) countQb.andWhere("s.airline_v2 ->> 'airlineType' = :airlineType", { airlineType: query.airlineType });
    if (query.status)       countQb.andWhere('s.status = :status',          { status: query.status });
    if (query.search) {
      countQb.andWhere('(s.name ILIKE :q OR s.code ILIKE :q)', { q: `%${query.search}%` });
    }

    const [rawIds, total] = await Promise.all([
      idQb.getRawMany(),
      countQb.getCount(),
    ]);

    if (rawIds.length === 0) {
      return { data: [], total, page, limit };
    }

    // ── Step 3: fetch full entities with join using the paginated IDs ────────
    const ids = rawIds.map((r: { id: string }) => r.id);
    const data = await this.repo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.category', 'cat')
      .where('s.id IN (:...ids)', { ids })
      .orderBy('s.created_at', 'DESC')
      .getMany();

    // Keep the A–Z order established by the ID query (the entity fetch above
    // has no guaranteed name ordering).
    if (query.sort === 'name') {
      const pos = new Map<string, number>(ids.map((id: string, i: number): [string, number] => [id, i]));
      data.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
    }

    return { data, total, page, limit };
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
      fiscalYearId: dto.fiscalYearId ?? null,
      code,
      name:   dto.name?.trim() || `${SERVICE_CODE_PREFIXES[category.name] ?? 'SVC'}-${code}`,
      status: (dto.status ?? 'active') as ServiceStatus,
    });

    const saved = await this.repo.save(entity);
    return this.findOne(saved.id);
  }

  async importFromFiscalYear(
    sourceFiscalYearId: string,
    targetFiscalYearId: string,
  ): Promise<{ imported: number }> {
    const sources = await this.repo.find({
      where: { fiscalYearId: sourceFiscalYearId },
      relations: ['category'],
      withDeleted: false,
    });

    if (sources.length === 0) return { imported: 0 };

    let imported = 0;
    for (const src of sources) {
      const newCode = await this.generateCode(src.category?.name ?? 'Service');
      const copy = this.repo.create({
        fiscalYearId:         targetFiscalYearId,
        categoryId:           src.categoryId,
        partnerGroupId:       src.partnerGroupId,
        partnerGroupName:     src.partnerGroupName,
        code:                 newCode,
        name:                 src.name,
        transportVendorRates: src.transportVendorRates,
        AirlineServices:      src.AirlineServices,
        additionalProducts:   src.additionalProducts,
        guideStaffRates:      src.guideStaffRates,
        permitRates:          src.permitRates,
        airlineV2:            src.airlineV2,
        serviceActivities:    src.serviceActivities,
        status:               'active' as ServiceStatus,
        notes:                src.notes,
        pickupTime:           src.pickupTime,
      });
      await this.repo.save(copy);
      imported++;
    }

    return { imported };
  }

  // ── Update ────────────────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateServiceDto): Promise<Service> {
    const existing = await this.findOne(id);

    // ── Capture snapshot BEFORE applying the incoming changes ─────────────────
    // The snapshot records what the service looked like immediately before
    // this update. The frontend history tab displays these oldest-to-newest.
    await this.historyRepo.save(
      this.historyRepo.create({
        serviceId: id,
        snapshot: {
          name:                 existing.name,
          categoryId:           existing.categoryId,
          categoryName:         existing.category?.name ?? null,
          partnerGroupId:       existing.partnerGroupId,
          partnerGroupName:     existing.partnerGroupName,
          status:               existing.status,
          transportVendorRates: existing.transportVendorRates ?? null,
          airlineServices:      existing.AirlineServices ?? null,
          additionalProducts:   existing.additionalProducts ?? null,
          guideStaffRates:      existing.guideStaffRates ?? null,
          permitRates:          existing.permitRates ?? null,
          airlineV2:            existing.airlineV2 ?? null,
          serviceActivities:    existing.serviceActivities ?? null,
          notes:                existing.notes ?? null,
          pickupTime:           existing.pickupTime ?? null,
          // Record the DB updatedAt so the frontend can display
          // "was previously updated at …"
          updatedAt:            existing.updatedAt,
        },
        changedBy: null, // populate from request context / JWT later if needed
      }),
    );

    Object.assign(existing, dto);
    const saved = await this.repo.save(existing);
    return this.findOne(saved.id);
  }

  // ── Remove ────────────────────────────────────────────────────────────────────

  async remove(id: string): Promise<void> {
    const existing = await this.findOne(id);
    await this.repo.softRemove(existing);
  }

  // ── History ───────────────────────────────────────────────────────────────────

  /**
   * Returns all history snapshots for a service, newest-first.
   * Each row represents the state BEFORE one update was applied.
   */
  async listHistory(serviceId: string): Promise<ServiceHistory[]> {
    // Verify the service exists to return a proper 404 instead of empty array
    await this.findOne(serviceId);

    return this.historyRepo.find({
      where:  { serviceId },
      order:  { createdAt: 'DESC' },
      // Omit the full service relation — we only need the flat snapshot
      select: ['id', 'serviceId', 'snapshot', 'changedBy', 'createdAt'],
    });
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

  // ── Recalculate helpers (unchanged) ───────────────────────────────────────────

  async recalculateByInventorySector(
    inventorySectorId: string,
    updatedRates: {
      baseFareRate:      number;
      fuelSurchargeRate: number;
      airportRate:       number;
    },
    vatRate: number,
  ): Promise<{ updated: number }> {
    const allAirline = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .where('s.deleted_at IS NULL')
      .andWhere("cat.name = 'Airline'")
      .getMany();

    const affected = allAirline.filter(svc => {
      const av2 = (svc as any).airlineV2 as AirlineV2 | null;
      return av2?.sectors?.some(sec => sec.inventorySectorId === inventorySectorId);
    });

    if (affected.length === 0) return { updated: 0 };

    let updated = 0;

    for (const svc of affected) {
      const av2       = (svc as any).airlineV2 as AirlineV2;
      const markupPct = av2.markupPct ?? 0;

      const newSectors: AirlineSectorV2[] = av2.sectors.map(sec => {
        if (sec.inventorySectorId !== inventorySectorId) return sec;

        const base    = updatedRates.baseFareRate;
        const fuel    = updatedRates.fuelSurchargeRate;
        const airport = updatedRates.airportRate;

        const vatOnBase = r2(base * vatRate / 100);
        const vatOnFuel = r2(fuel * vatRate / 100);

        const sellingNPR           = r2(base + vatOnBase + fuel + vatOnFuel + airport);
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

        const vatOnBase  = r2(base * effectiveVat / 100);
        const vatOnFuel  = r2(fuel * effectiveVat / 100);
        const sellingNPR = r2(base + vatOnBase + fuel + vatOnFuel + airport);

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

    // Charter flights are priced manually (base USD + per-sector markup) and have no
    // VAT / fuel / airport components, so a global VAT / USD-rate recalculation must
    // never touch them.
    const withV2 = allAirline.filter(
      svc => svc.airlineV2?.sectors?.length && svc.airlineV2.airlineType !== 'charter',
    );
    if (withV2.length === 0) return { updated: 0 };

    for (const svc of withV2) {
      const av2       = svc.airlineV2!;
      const markupPct = av2.markupPct ?? 0;

      const newSectors: AirlineSectorV2[] = av2.sectors.map(sec => {
        const base    = sec.baseFareRate;
        const fuel    = sec.fuelSurchargeRate;
        const airport = sec.airportTaxRate;

        const vatOnBase  = r2(base * effectiveVat / 100);
        const vatOnFuel  = r2(fuel * effectiveVat / 100);
        const sellingNPR = r2(base + vatOnBase + fuel + vatOnFuel + airport);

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

function roundTwo(n: number): number { return Math.round(n * 100) / 100; }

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