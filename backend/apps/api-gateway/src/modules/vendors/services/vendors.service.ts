import {
  Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vendor, VendorStatus, VendorTier } from '../entities/vendor.entity';
import { VendorPartnerGroup } from '../entities/vendor.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
import { VendorContractScheduler } from '../scheduler/vendor-contract.schedular';

const CATEGORY_PREFIXES: Record<string, string> = {
  'Hotel / Lodge':   'HTL',
  'Transport':       'TRN',
  'Airline':         'AIR',
  'Guide / Staff':   'GDE',
  'DMC / Receptive': 'DMC',
  'Activity':        'ACT',
  'Miscellaneous':   'MSC',
};

// ── Normalize JSONB sub-arrays to always use camelCase keys ──────────────────

// ── Defensive unwrap: handles [[obj]] → [obj] for any JSONB arrays that were
// saved before @Type(() => Object) was added to the DTO (class-transformer bug
// with enableImplicitConversion wraps array-of-objects as array-of-arrays).
function unwrapArray(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  // If first element is itself an array, flatten one level
  if (arr.length > 0 && Array.isArray(arr[0])) return arr[0];
  return arr;
}

function normalizeMealServices(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(s => ({
    name:      s.name      ?? s.service_name ?? '',
    unit:      s.unit      ?? '',
    nettRate:  s.nettRate  ?? s.nett_rate  ?? s.nettrate  ?? 0,
    fitRate:   s.fitRate   ?? s.fit_rate   ?? s.fitrate   ?? 0,
    gitRate:   s.gitRate   ?? s.git_rate   ?? s.gitrate   ?? 0,
    mandatory: s.mandatory ?? false,
  }));
}

// ✅ Preserve extra fields (e.g. days[] on __package__ rows)
function normalizeAdditionalProducts(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(p => {
    const base: any = {
      name:     p.name     ?? p.product_name ?? '',
      unit:     p.unit     ?? '',
      fitRate:  p.fitRate  ?? p.fit_rate  ?? p.fitrate  ?? 0,
      gitRate:  p.gitRate  ?? p.git_rate  ?? p.gitrate  ?? 0,
    };
    if (p.unit === '__package__') {
      if (p.duration    != null)       base.duration     = p.duration;
      if (p.description != null)       base.description  = p.description;
      if (Array.isArray(p.inclusions)) base.inclusions   = p.inclusions;
      if (Array.isArray(p.days))       base.days         = p.days;
      if (Array.isArray(p.pricing)) {
        base.pricing = p.pricing.map((r: any) => ({
          id:       r.id       ?? undefined,
          label:    r.label    ?? '',
          nett:     Number(r.nett    ?? 0),
          fit:      Number(r.fit     ?? r.fitRate  ?? r.fit_rate  ?? 0),
          git:      Number(r.git     ?? r.gitRate  ?? r.git_rate  ?? 0),
        }));
      }
    }
    return base;
  });
}
/**
 * FIX: Preserve the full seasons[] array that the frontend now sends.
 * Previous normalizer silently dropped seasons, making the detail view
 * show nothing for meals and seasonal pricing.
 *
 * Also handles both new shape (seasons[]) and legacy shape (flat nettPayable)
 * so old records still render correctly.
 */
function normalizeRoomTypeRates(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(r => {
    // Normalize seasons first so we can back-fill top-level fields from them
    let seasons: any[] | undefined;
    if (Array.isArray(r.seasons) && r.seasons.length > 0) {
      seasons = r.seasons.map((s: any) => ({
        id:          s.id          ?? '',
        name:        s.name        ?? 'Default Season',
        dateFrom:    s.dateFrom    ?? s.date_from    ?? '',
        dateTo:      s.dateTo      ?? s.date_to      ?? '',
        nettPayable: s.nettPayable ?? s.nett_payable ?? {},
        fit:         s.fit         ?? {},
        git:         s.git         ?? {},
      }));
    }

    // Top-level nett/fit/git: prefer stored flat values; if empty fall back
    // to seasons[0] so the detail view always has data to render.
    const storedNett = r.nettPayable ?? r.nett_payable ?? r.nettpayable ?? {};
    const storedFit  = r.fit ?? {};
    const storedGit  = r.git ?? {};
    const firstSeason = seasons?.[0];
    const hasTopLevel = Object.keys(storedNett).length > 0 ||
                        Object.keys(storedFit).length  > 0 ||
                        Object.keys(storedGit).length  > 0;

    const base: any = {
      roomTypeName: r.roomTypeName ?? r.room_type_name ?? r.roomtypename ?? '',
      description:  r.description ?? undefined,
      nettPayable:  hasTopLevel ? storedNett : (firstSeason?.nettPayable ?? {}),
      fit:          hasTopLevel ? storedFit  : (firstSeason?.fit         ?? {}),
      git:          hasTopLevel ? storedGit  : (firstSeason?.git         ?? {}),
    };

    if (seasons) base.seasons = seasons;

    return base;
  });
}

/**
 * FIX: Normalize childPricing field name variants.
 *
 * The entity interface uses fitPct/gitPct, but the frontend DTO (ChildBracket)
 * sends fitValue/gitValue. Normalise on the way out so consumers always get
 * both aliases and never see undefined.
 */
function normalizeChildPricing(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(c => ({
    id:           c.id           ?? undefined,
    label:        c.label        ?? '',
    ageFrom:      c.ageFrom      ?? c.age_from      ?? 0,
    ageTo:        c.ageTo        ?? c.age_to        ?? 0,
    chargeType:   c.chargeType   ?? c.charge_type   ?? 'percent',
    // Support both naming conventions
    fitValue:     c.fitValue     ?? c.fitPct        ?? c.fit_pct  ?? 0,
    gitValue:     c.gitValue     ?? c.gitPct        ?? c.git_pct  ?? 0,
    // Also keep the entity-spec names for any downstream consumers
    fitPct:       c.fitPct       ?? c.fitValue      ?? c.fit_pct  ?? 0,
    gitPct:       c.gitPct       ?? c.gitValue      ?? c.git_pct  ?? 0,
    withExtraBed: c.withExtraBed ?? c.with_extra_bed ?? false,
  }));
}

function normalizeCancellationPolicy(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(t => ({
    id:                t.id                ?? undefined,
    daysBeforeArrival: t.daysBeforeArrival ?? t.days_before_arrival ?? 0,
    chargeType:        t.chargeType        ?? t.charge_type         ?? 'percent',
    chargeValue:       t.chargeValue       ?? t.charge_value        ?? t.chargePct ?? 0,
    // Keep legacy chargePct alias too
    chargePct:         t.chargePct         ?? t.chargeValue         ?? 0,
    note:              t.note              ?? '',
  }));
}

function normalizeVendor(vendor: Vendor): Vendor {
  if (vendor.mealExtraServices)    vendor.mealExtraServices    = normalizeMealServices(vendor.mealExtraServices);
  if (vendor.additionalProducts)   vendor.additionalProducts   = normalizeAdditionalProducts(vendor.additionalProducts);
  if (vendor.roomTypeRates)        vendor.roomTypeRates        = normalizeRoomTypeRates(vendor.roomTypeRates);
  if (vendor.childPricing)         (vendor as any).childPricing = normalizeChildPricing((vendor as any).childPricing);
  if (vendor.cancellationPolicy)   vendor.cancellationPolicy   = normalizeCancellationPolicy(vendor.cancellationPolicy as any) as any;

  // Normalize hotelRooms JSONB — pass through as-is, just unwrap if double-nested
  if ((vendor as any).hotelRooms) {
    (vendor as any).hotelRooms = unwrapArray((vendor as any).hotelRooms).map((r: any) => ({
      name:     r.name     ?? '',
      quantity: r.quantity ?? 1,
    }));
  }

  // Normalize salesEmail (pass through)
  // salesEmail is a plain column so TypeORM returns it automatically.

  // Backward-compat: if agentPricing is null but marketPricing existed in older data, alias it
  if (!vendor.agentPricing && (vendor as any).marketPricing) {
    vendor.agentPricing = (vendor as any).marketPricing;
  }
  return vendor;
}

@Injectable()
export class VendorService {
  constructor(
    @InjectRepository(Vendor)               private vendorRepo:        Repository<Vendor>,
    @InjectRepository(VendorCategory)       private categoryRepo:      Repository<VendorCategory>,
    @InjectRepository(VendorPartnerGroup)   private partnerGroupRepo:  Repository<VendorPartnerGroup>,
    private readonly contractScheduler:   VendorContractScheduler,
  ) {}

  async list(query: VendorQueryDto = {}): Promise<Vendor[]> {
    const qb = this.vendorRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.category', 'cat')
      .where('v.deleted_at IS NULL')
      .orderBy('v.created_at', 'DESC');

    if (query.categoryId) qb.andWhere('v.category_id = :cid', { cid: query.categoryId });
    if (query.status)     qb.andWhere('v.status = :status', { status: query.status });
    if (query.tier)       qb.andWhere('v.tier = :tier', { tier: query.tier });
    if (query.search) {
      qb.andWhere(
        '(v.name ILIKE :q OR v.code ILIKE :q OR v.city ILIKE :q)',
        { q: `%${query.search}%` },
      );
    }
    const vendors = await qb.getMany();
    return vendors.map(normalizeVendor);
  }

  async stats() {
    const rows = await this.vendorRepo
      .createQueryBuilder('v')
      .select('v.category_id', 'categoryId')
      .addSelect('cat.name', 'categoryName')
      .addSelect('COUNT(v.id)', 'count')
      .leftJoin('v.category', 'cat')
      .where('v.deleted_at IS NULL')
      .groupBy('v.category_id')
      .addGroupBy('cat.name')
      .getRawMany();
    return rows.map(r => ({ categoryId: r.categoryId, categoryName: r.categoryName, count: Number(r.count) }));
  }

  async findOne(id: string): Promise<Vendor> {
    const vendor = await this.vendorRepo.findOne({ where: { id }, relations: ['category'] });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return normalizeVendor(vendor);
  }

  async findOneWithGroup(id: string): Promise<{ vendor: Vendor; partnerGroup: VendorPartnerGroup | null }> {
    const vendor = await this.findOne(id);
    let partnerGroup: VendorPartnerGroup | null = null;

    if (vendor.partnerGroupId) {
      partnerGroup = await this.partnerGroupRepo.findOne({
        where: { id: vendor.partnerGroupId },
      });
    }

    return { vendor, partnerGroup };
  }

  async listHotels(): Promise<Vendor[]> {
    const qb = this.vendorRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.category', 'cat')
      .where('v.deleted_at IS NULL')
      .andWhere('cat.name = :name', { name: 'Hotel / Lodge' })
      .andWhere('v.status = :status', { status: 'active' })
      .orderBy('v.name', 'ASC');
    return (await qb.getMany()).map(normalizeVendor);
  }

  async create(dto: CreateVendorDto): Promise<Vendor> {
    const category = await this.categoryRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) throw new NotFoundException('Category not found');
    const code = await this.generateCode(category.name);
    const agentPricing = (dto as any).agentPricing ?? (dto as any).marketPricing ?? undefined;
    const vendor = this.vendorRepo.create({
      ...dto,
      agentPricing,
      code,
      status: (dto.status ?? 'pending') as VendorStatus,
      tier:   (dto.tier   ?? 'Primary') as VendorTier,
    });
    const saved = await this.vendorRepo.save(vendor);
    return this.findOne(saved.id);
  }

  async update(id: string, dto: UpdateVendorDto): Promise<Vendor> {
    const vendor = await this.findOne(id);
    const agentPricing = (dto as any).agentPricing ?? (dto as any).marketPricing ?? (vendor as any).agentPricing;
    Object.assign(vendor, dto, { agentPricing });
    const saved = await this.vendorRepo.save(vendor);
    const updated = await this.findOne(saved.id);

    // ← Fire contract notification immediately if contractEnd was touched
    if (dto.contractEnd !== undefined) {
      await this.contractScheduler.checkContractForVendor(updated).catch(err =>
        // Don't fail the update if email fails
        console.error('Contract notification error after update:', err),
      );
    }

    return updated;
  }

  async propagateGroupMargins(groupId: string, fitMargin: number, gitMargin: number, commissionMargin: number): Promise<void> {
    await this.vendorRepo
      .createQueryBuilder()
      .update(Vendor)
      .set({})
      .where('partner_group_id = :groupId', { groupId })
      .execute();
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.vendorRepo.softDelete(id);
  }

  private async generateCode(categoryName: string): Promise<string> {
    const prefix = CATEGORY_PREFIXES[categoryName] ?? 'MSC';

    const base = await this.vendorRepo
      .createQueryBuilder('v')
      .leftJoin('v.category', 'cat')
      .where('cat.name = :name', { name: categoryName })
      .withDeleted()
      .getCount();

    let seq = base + 1;
    const MAX_TRIES = 200;

    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
      const exists = await this.vendorRepo.findOne({
        where: { code: candidate },
        withDeleted: true,
      });
      if (!exists) return candidate;
      seq++;
    }

    return `${prefix}-${Date.now()}`;
  }
}