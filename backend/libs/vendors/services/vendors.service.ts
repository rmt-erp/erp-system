import {
  Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vendor, VendorStatus, VendorTier } from '../entities/vendor.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';

// ── Category prefix map ───────────────────────────────────────────────────────
// Keys are the bare names WITHOUT emoji — strippedCategoryName() is applied
// before lookup so both "Hotel / Lodge" and "🏨 Hotel / Lodge" hit 'HTL'.
const CATEGORY_PREFIXES: Record<string, string> = {
  'Hotel / Lodge':   'HTL',
  'Transport':       'TRN',
  'Airline':         'AIR',
  'Guide / Staff':   'GDE',
  'DMC / Receptive': 'DMC',
  'Activity':        'ACT',
  'Miscellaneous':   'MSC',
};

// Strip a leading emoji (and any trailing whitespace after it) from a string.
// Works for both "🏨 Hotel / Lodge" → "Hotel / Lodge"
// and plain "Hotel / Lodge" → "Hotel / Lodge" (no-op).
function strippedCategoryName(name: string): string {
  return name.replace(/^\p{Emoji_Presentation}\s*/u, '').trim();
}

// ── JSONB array sanitizer ─────────────────────────────────────────────────────
// The frontend occasionally sends Array instances with named string properties
// instead of plain objects. This happens when form state uses:
//   Object.assign([], item)  or  rows[i]['key'] = val
// on an Array instead of a plain object literal.
//
// JSON.stringify silently drops named properties on Arrays, so PostgreSQL ends
// up storing empty objects: [{}, {}, ...] — correct count, empty values.
//
// This function detects the pattern via Object.keys() and converts each item
// to a plain object by copying all own enumerable string keys.
//
//   Bug input:  [ Array { name: 'Breakfast', nettRate: 3 }, ... ]
//   Fixed:      [ { name: 'Breakfast', nettRate: 3 }, ... ]
function sanitizeJsonbArray(value: any[] | null | undefined): any[] | null {
  if (!value || !Array.isArray(value)) return value ?? null;

  const result = value
    .map(item => {
      if (item === null || item === undefined) return null;

      // Already a plain object — pass through unchanged
      if (!Array.isArray(item) && typeof item === 'object') return item;

      // Array instance with named string properties (the bug case)
      if (Array.isArray(item)) {
        const keys = Object.keys(item); // string keys only, NOT numeric indices
        if (keys.length === 0) return null; // truly empty array artefact — drop
        const obj: Record<string, any> = {};
        for (const k of keys) obj[k] = (item as any)[k];
        return obj;
      }

      return null;
    })
    .filter(Boolean);

  return result.length ? result : null;
}

// JSONB column names that need sanitizing before every save
const JSONB_FIELDS = [
  'roomTypeRates',
  'mealExtraServices',
  'childPricing',
  'marketPricing',
  'rateSeasons',
  'cancellationPolicy',
  'inclusionTags',
  'additionalProducts',
] as const;

function sanitizeVendorPayload<T extends Partial<CreateVendorDto>>(dto: T): T {
  const out = { ...dto };
  for (const field of JSONB_FIELDS) {
    if (field in out) {
      (out as any)[field] = sanitizeJsonbArray((out as any)[field]);
    }
  }
  return out;
}

// ── Normalize JSONB sub-arrays to always use camelCase keys ──────────────────
// PostgreSQL stores JSONB exactly as inserted; if the frontend sent camelCase
// the DB has camelCase. This normalizer is a safety net for any snake_case data.
function normalizeMealServices(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  return arr.map(s => ({
    name:      s.name      ?? s.service_name ?? '',
    unit:      s.unit      ?? '',
    nettRate:  s.nettRate  ?? s.nett_rate  ?? s.nettrate  ?? 0,
    fitRate:   s.fitRate   ?? s.fit_rate   ?? s.fitrate   ?? 0,
    gitRate:   s.gitRate   ?? s.git_rate   ?? s.gitrate   ?? 0,
    mandatory: s.mandatory ?? false,
  }));
}

function normalizeAdditionalProducts(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  return arr.map(p => ({
    name:     p.name     ?? p.product_name ?? '',
    unit:     p.unit     ?? '',
    currency: p.currency ?? 'NPR',
    fitRate:  p.fitRate  ?? p.fit_rate  ?? p.fitrate  ?? 0,
    gitRate:  p.gitRate  ?? p.git_rate  ?? p.gitrate  ?? 0,
  }));
}

function normalizeRoomTypeRates(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  return arr.map(r => ({
    roomTypeName: r.roomTypeName ?? r.room_type_name ?? r.roomtypename ?? '',
    nettPayable:  r.nettPayable  ?? r.nett_payable   ?? r.nettpayable  ?? {},
    fit:          r.fit          ?? {},
    git:          r.git          ?? {},
  }));
}

function normalizeVendor(vendor: Vendor): Vendor {
  if (vendor.mealExtraServices)  vendor.mealExtraServices  = normalizeMealServices(vendor.mealExtraServices);
  if (vendor.additionalProducts) vendor.additionalProducts = normalizeAdditionalProducts(vendor.additionalProducts);
  if (vendor.roomTypeRates)      vendor.roomTypeRates      = normalizeRoomTypeRates(vendor.roomTypeRates);
  return vendor;
}

@Injectable()
export class VendorService {
  constructor(
    @InjectRepository(Vendor)          private vendorRepo: Repository<Vendor>,
    @InjectRepository(VendorCategory)  private categoryRepo: Repository<VendorCategory>,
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

  // Expose hotel vendors for the Hotel Inventory page.
  // Uses ILIKE '%Hotel / Lodge%' so it matches both the plain name
  // ("Hotel / Lodge") and the emoji-prefixed seeded name ("🏨 Hotel / Lodge").
  async listHotels(): Promise<Vendor[]> {
    const qb = this.vendorRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.category', 'cat')
      .where('v.deleted_at IS NULL')
      .andWhere('cat.name ILIKE :name', { name: '%Hotel / Lodge%' })
      .andWhere('v.status = :status', { status: 'active' })
      .orderBy('v.name', 'ASC');
    return (await qb.getMany()).map(normalizeVendor);
  }

  async create(dto: CreateVendorDto): Promise<Vendor> {
    const category = await this.categoryRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) throw new NotFoundException('Category not found');

    // Sanitize JSONB fields — fixes Array-with-named-props serialization bug
    const clean = sanitizeVendorPayload(dto);

    const code = await this.generateCode(category.name);
    const vendor = this.vendorRepo.create({
      ...clean,
      code,
      status: (clean.status ?? 'pending') as VendorStatus,
      tier:   (clean.tier   ?? 'Primary') as VendorTier,
    });
    return normalizeVendor(await this.vendorRepo.save(vendor));
  }

  async update(id: string, dto: UpdateVendorDto): Promise<Vendor> {
    const vendor = await this.findOne(id);

    // Sanitize JSONB fields — fixes Array-with-named-props serialization bug
    const clean = sanitizeVendorPayload(dto);

    Object.assign(vendor, clean);
    return normalizeVendor(await this.vendorRepo.save(vendor));
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.vendorRepo.softDelete(id);
  }

  private async generateCode(categoryName: string): Promise<string> {
    // Strip leading emoji before looking up the prefix key so that
    // "🏨 Hotel / Lodge" and "Hotel / Lodge" both resolve to 'HTL'.
    const stripped = strippedCategoryName(categoryName);
    const prefix   = CATEGORY_PREFIXES[stripped] ?? 'MSC';

    const count = await this.vendorRepo
      .createQueryBuilder('v')
      .leftJoin('v.category', 'cat')
      .where('cat.name ILIKE :name', { name: `%${stripped}%` })
      .withDeleted()
      .getCount();

    const seq       = String(count + 1).padStart(3, '0');
    const candidate = `${prefix}-${seq}`;
    const exists    = await this.vendorRepo.findOne({ where: { code: candidate }, withDeleted: true });
    if (exists) return `${prefix}-${String(count + 2).padStart(3, '0')}`;
    return candidate;
  }
}