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

  // Also expose hotel vendors specifically for Hotel Inventory page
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
    return normalizeVendor(await this.vendorRepo.save(vendor));
  }

  async update(id: string, dto: UpdateVendorDto): Promise<Vendor> {
    const vendor = await this.findOne(id);
    Object.assign(vendor, dto);
    return normalizeVendor(await this.vendorRepo.save(vendor));
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.vendorRepo.softDelete(id);
  }

  private async generateCode(categoryName: string): Promise<string> {
    const prefix = CATEGORY_PREFIXES[categoryName] ?? 'MSC';
    const count = await this.vendorRepo
      .createQueryBuilder('v')
      .leftJoin('v.category', 'cat')
      .where('cat.name = :name', { name: categoryName })
      .withDeleted()
      .getCount();
    const seq = String(count + 1).padStart(3, '0');
    const candidate = `${prefix}-${seq}`;
    const exists = await this.vendorRepo.findOne({ where: { code: candidate }, withDeleted: true });
    if (exists) return `${prefix}-${String(count + 2).padStart(3, '0')}`;
    return candidate;
  }
}