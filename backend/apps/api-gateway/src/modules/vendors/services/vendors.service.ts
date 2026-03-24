import {
  Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vendor, VendorStatus, VendorTier } from '../entities/vendor.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';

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
    const vendor = this.vendorRepo.create({
      ...dto,
      code,
      status: (dto.status ?? 'pending') as VendorStatus,
      tier:   (dto.tier   ?? 'Primary') as VendorTier,
    });
    const saved = await this.vendorRepo.save(vendor);
    // FIX: reload with category relation so the returned object always has category populated.
    // Without this, vendor.category is null in the response which crashes the frontend
    // with "can't access property 'name', vendor.category is null".
    return this.findOne(saved.id);
  }

  async update(id: string, dto: UpdateVendorDto): Promise<Vendor> {
    const vendor = await this.findOne(id);
    Object.assign(vendor, dto);
    const saved = await this.vendorRepo.save(vendor);
    return this.findOne(saved.id);
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.vendorRepo.softDelete(id);
  }

  /**
   * FIX: generateCode now loops until it finds a genuinely free code slot.
   *
   * The original implementation only checked ONE fallback (count+2). If a burst
   * of concurrent creates caused count+1 AND count+2 to both be taken by the
   * time the third call checked, PostgreSQL would still throw a unique-constraint
   * violation ("A record with this value already exists").
   *
   * The fix: keep incrementing the sequence number until we find a slot that
   * doesn't exist in the DB. We cap the loop at 200 iterations to prevent an
   * infinite loop in the unlikely event the table is huge.
   */
  private async generateCode(categoryName: string): Promise<string> {
    const prefix = CATEGORY_PREFIXES[categoryName] ?? 'MSC';

    // Start from (total count including soft-deleted) + 1 so we don't reuse
    // codes that were assigned to deleted vendors.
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

    // Absolute fallback — use a timestamp suffix to guarantee uniqueness
    return `${prefix}-${Date.now()}`;
  }
}