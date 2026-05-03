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
import { AirportTax, FuelSurcharge } from '../../inventory/entities/inventory.entity';
import { CreateServiceDto, UpdateServiceDto, ServiceQueryDto } from '../dto/service.dto';

@Injectable()
export class ServiceService {
  constructor(
    @InjectRepository(Service)
    private readonly repo: Repository<Service>,

    @InjectRepository(VendorCategory)
    private readonly categoryRepo: Repository<VendorCategory>,

    @InjectRepository(AirportTax)
    private readonly airportTaxRepo: Repository<AirportTax>,

    @InjectRepository(FuelSurcharge)
    private readonly fuelSurchargeRepo: Repository<FuelSurcharge>,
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

  async recalculateAirlineServicesForGroup(
    partnerGroupId: string,
    vatRate:        number,  // percentage e.g. 10 means 10%
  ): Promise<{ updated: number }> {

    // Load all airline services for this partner group
    const services = await this.repo.find({
      where:     { partnerGroupId },
      relations: ['category'],
    });

    const airlineServices = services.filter(
      s => s.category?.name === 'Airline' && s.airlineV2 != null,
    );

    if (airlineServices.length === 0) return { updated: 0 };

    // Load all fuel surcharges and airport taxes from inventory
    const [allFuelSurcharges, allAirportTaxes] = await Promise.all([
      this.fuelSurchargeRepo.find({ where: { isActive: true } }),
      this.airportTaxRepo.find({ where: { isActive: true } }),
    ]);

    // Helpers: normalise strings for fuzzy matching
    const norm = (s: string | null | undefined) =>
      (s ?? '').toLowerCase().replace(/[\s\-–—]/g, '');

    const getFuelSurcharge = (sector: AirlineSectorV2): number => {
  // Sector stores sectorName e.g. "BRT-KTM", not separate from/to fields
    const sectorKey = norm(sector.sectorName ?? `${sector.from ?? ''}${sector.to ?? ''}`);
    const match = allFuelSurcharges.find(fs => norm(fs.sectorName) === sectorKey)
      ?? allFuelSurcharges.find(fs => sectorKey.includes(norm(fs.sectorName)))
      ?? allFuelSurcharges[0];
    const pct = match?.surchargeMarkup ?? 0;
    console.log(
      `[recalcAirline] Fuel surcharge for ${sector.sectorName}: ${pct}% (matched: "${match?.sectorName ?? 'none'}")`,
    );
    return pct;
  };

  const getAirportTax = (sector: AirlineSectorV2): number => {
    // Sector stores airportName directly
    const airportKey = norm(sector.airportName ?? sector.to ?? '');
    const match = allAirportTaxes.find(at => norm(at.airportName) === airportKey)
      ?? allAirportTaxes.find(at => norm(at.airportName).includes(airportKey) || airportKey.includes(norm(at.airportName)))
      ?? allAirportTaxes[0];
    const pct = match?.taxMarkup ?? 0;
    console.log(
      `[recalcAirline] Airport tax for ${sector.airportName}: ${pct}% (matched: "${match?.airportName ?? 'none'}")`,
    );
    return pct;
  };

    // Fetch USD exchange rate
    let usdRate: number | undefined;
    try {
      const rows = await this.repo.manager.query<{ rate_to_npr: string }[]>(
        `SELECT er.rate_to_npr
        FROM setting_schema.exchange_rate er
        INNER JOIN setting_schema.currency c
          ON c.id = er.currency_id
        INNER JOIN setting_schema.fiscal_years fy
          ON fy.id = er.fiscal_year_id
        WHERE UPPER(c.code) = 'USD'
          AND fy.is_active = true
          AND fy.is_closed = false
        ORDER BY er.updated_at DESC
        LIMIT 1`,
      );
      const raw = rows?.[0]?.rate_to_npr;
      usdRate = raw ? Number(raw) : undefined;
      console.log('[recalcAirline] usdRate from DB:', usdRate);
    } catch (err) {
      console.error('[recalcAirline] Failed to fetch USD rate:', err);
    }

    let updated = 0;

    for (const svc of airlineServices) {
      const v2     = svc.airlineV2!;
      const isIntl = v2.serviceType === 'international';

      if (isIntl && (!usdRate || usdRate <= 0)) {
        console.warn(`[recalcAirline] Skipping international svc=${svc.id} — no valid USD rate`);
        continue;
      }

      svc.airlineV2 = {
        ...v2,
        vatRate,
        sectors: v2.sectors.map(sector => {
          // Look up the actual rates from inventory for this specific sector
          const fuelSurcharge = getFuelSurcharge(sector);
          const airportTax    = getAirportTax(sector);

          // ── Economy ───────────────────────────────────────────────────────────
          // Base price = sector.economyNett (stored on the service itself)
          const ecoVatAmt     = roundTwo(sector.economyNett * vatRate      / 100);
          const ecoFuelAmt    = roundTwo(sector.economyNett * fuelSurcharge / 100);
          const ecoAirportAmt = roundTwo(sector.economyNett * airportTax   / 100);
          const ecoTotalNpr   = sector.economyNett + ecoVatAmt + ecoFuelAmt + ecoAirportAmt;

          // ── Business ──────────────────────────────────────────────────────────
          const bizVatAmt     = roundTwo(sector.businessNett * vatRate      / 100);
          const bizFuelAmt    = roundTwo(sector.businessNett * fuelSurcharge / 100);
          const bizAirportAmt = roundTwo(sector.businessNett * airportTax   / 100);
          const bizTotalNpr   = sector.businessNett + bizVatAmt + bizFuelAmt + bizAirportAmt;

          // Convert to USD for international, keep NPR for national
          const ecoVat     = isIntl ? Math.ceil(ecoVatAmt   / usdRate!) : ecoVatAmt;
          const bizVat     = isIntl ? Math.ceil(bizVatAmt   / usdRate!) : bizVatAmt;
          const ecoSelling = isIntl ? Math.ceil(ecoTotalNpr / usdRate!) : roundTwo(ecoTotalNpr);
          const bizSelling = isIntl ? Math.ceil(bizTotalNpr / usdRate!) : roundTwo(bizTotalNpr);

          console.log(
            `[recalcAirline] ${sector.from}-${sector.to}`,
            `| eco nett=${sector.economyNett} vat=${ecoVatAmt} fuel=${ecoFuelAmt} airport=${ecoAirportAmt} total_npr=${ecoTotalNpr} → selling=${ecoSelling}`,
            `| biz nett=${sector.businessNett} vat=${bizVatAmt} fuel=${bizFuelAmt} airport=${bizAirportAmt} total_npr=${bizTotalNpr} → selling=${bizSelling}`,
          );

          return {
            ...sector,
            currency:              isIntl ? 'USD' : 'NPR',
            economyVat:            ecoVat,
            economySelling:        ecoSelling,
            businessVat:           bizVat,
            businessSelling:       bizSelling,
            fuelSurchargeMarkup:   fuelSurcharge,   // ← add this
            airportTaxMarkup:      airportTax, 
            // Snapshot the actual values used so UI can display what was applied
            fuelSurchargeSnapshot: fuelSurcharge,
            airportTaxSnapshot:    airportTax,
            vatRateSnapshot:       vatRate,
          };
        }),
        // Store snapshots at v2 level too (aggregated from sectors — use first sector as representative)
        partnerGroupFuelSurcharge: v2.sectors.length > 0 ? getFuelSurcharge(v2.sectors[0]) : 0,
        partnerGroupAirportTax:    v2.sectors.length > 0 ? getAirportTax(v2.sectors[0])    : 0,
      };

      await this.repo.save(svc);
      updated++;
    }

    return { updated };
  }

  async recalculateAllAirlineServices(vatRate: number): Promise<{ updated: number }> {
    const rows = await this.repo
      .createQueryBuilder('s')
      .leftJoin('s.category', 'cat')
      .select('DISTINCT s.partner_group_id', 'partnerGroupId')
      .where('s.deleted_at IS NULL')
      .andWhere('cat.name = :name', { name: 'Airline' })
      .andWhere('s.airline_v2 IS NOT NULL')
      .andWhere('s.partner_group_id IS NOT NULL')
      .getRawMany<{ partnerGroupId: string }>();

    let total = 0;
    for (const row of rows) {
      const result = await this.recalculateAirlineServicesForGroup(row.partnerGroupId, vatRate);
      total += result.updated;
    }
    return { updated: total };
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