import {
  Injectable, NotFoundException, BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vendor, VendorStatus, VendorTier } from '../entities/vendor.entity';
import { VendorPartnerGroup } from '../entities/vendor.entity';
import { VendorCategory } from '../../inventory/entities/inventory.entity';
import { CreateVendorDto, UpdateVendorDto, VendorQueryDto } from '../dto/vendor.dto';
import { VendorContractScheduler } from '../scheduler/vendor-contract.schedular';
import { VendorChangeLog, VendorChangeType } from '../entities/vendor-change-log.entity';
import {
  VendorChangeLogQueryDto,
  PaginatedChangeLogs,
} from '../dto/vendor-change-log-dto';
import { compareEntities, sanitizeVendorSnapshot } from '../utils/compare-entities.util';

const CATEGORY_PREFIXES: Record<string, string> = {
  'Hotel / Lodge':   'HTL',
  'Transport':       'TRN',
  'Airline':         'AIR',
  'Guide / Staff':   'GDE',
  'DMC / Receptive': 'DMC',
  'Activity Supplier':        'ACT',
  'Partner Inbound': 'PIN',
  'Miscellaneous':   'MSC',
};

// ── JSONB normalisation helpers ───────────────────────────────────────────────

function unwrapArray(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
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

function normalizeAdditionalProducts(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(p => {
    const base: any = {
      name:    p.name    ?? p.product_name ?? '',
      unit:    p.unit    ?? '',
      fitRate: p.fitRate ?? p.fit_rate ?? p.fitrate ?? 0,
      gitRate: p.gitRate ?? p.git_rate ?? p.gitrate ?? 0,
    };
    if (p.unit === '__package__') {
      if (p.duration    != null)       base.duration    = p.duration;
      if (p.description != null)       base.description = p.description;
      if (Array.isArray(p.inclusions)) base.inclusions  = p.inclusions;
      if (Array.isArray(p.days))       base.days        = p.days;
      const room = p.assignedRoom ?? p.assigned_room;
      if (room && (room.roomType ?? room.room_type)) {
        base.assignedRoom = {
          roomName: room.roomName ?? room.room_name ?? '',
          roomType: room.roomType ?? room.room_type,
          nett: Number(room.nett ?? 0),
          fit:  Number(room.fit  ?? 0),
          git:  Number(room.git  ?? 0),
        };
      }
      if (Array.isArray(p.pricing)) {
        base.pricing = p.pricing.map((r: any) => ({
          id:    r.id    ?? undefined,
          label: r.label ?? '',
          nett:  Number(r.nett  ?? 0),
          fit:   Number(r.fit   ?? r.fitRate ?? r.fit_rate ?? 0),
          git:   Number(r.git   ?? r.gitRate ?? r.git_rate ?? 0),
        }));
      }
      // ── Preserve validity dates ──────────────────────────────────────────
      if (p.validFrom  != null) base.validFrom  = p.validFrom  || null;
      if (p.validUntil != null) base.validUntil = p.validUntil || null;
    }
    return base;
  });
}

function normalizeRoomTypeRates(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(r => {
    let seasons: any[] | undefined;
    if (Array.isArray(r.seasons) && r.seasons.length > 0) {
      seasons = r.seasons.map((s: any) => ({
        id:          s.id          ?? '',
        name:        s.name        ?? 'Default Season',
        dateFrom:    s.dateFrom    ?? s.date_from ?? '',
        dateTo:      s.dateTo      ?? s.date_to   ?? '',
        nettPayable: s.nettPayable ?? s.nett_payable ?? {},
        fit:         s.fit ?? {},
        git:         s.git ?? {},
      }));
    }

    const storedNett  = r.nettPayable ?? r.nett_payable ?? r.nettpayable ?? {};
    const storedFit   = r.fit ?? {};
    const storedGit   = r.git ?? {};
    const firstSeason = seasons?.[0];
    const hasTopLevel =
      Object.keys(storedNett).length > 0 ||
      Object.keys(storedFit).length  > 0 ||
      Object.keys(storedGit).length  > 0;

    const base: any = {
      roomTypeName: r.roomTypeName ?? r.room_type_name ?? r.roomtypename ?? '',
      description:  r.description  ?? undefined,
      nettPayable:  hasTopLevel ? storedNett : (firstSeason?.nettPayable ?? {}),
      fit:          hasTopLevel ? storedFit  : (firstSeason?.fit         ?? {}),
      git:          hasTopLevel ? storedGit  : (firstSeason?.git         ?? {}),
    };
    if (seasons) base.seasons = seasons;
    return base;
  });
}

function normalizeChildPricing(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(c => ({
    id:           c.id           ?? undefined,
    label:        c.label        ?? '',
    ageFrom:      c.ageFrom      ?? c.age_from      ?? 0,
    ageTo:        c.ageTo        ?? c.age_to        ?? 0,
    chargeType:   c.chargeType   ?? c.charge_type   ?? 'percent',
    fitValue:     c.fitValue     ?? c.fitPct        ?? c.fit_pct  ?? 0,
    gitValue:     c.gitValue     ?? c.gitPct        ?? c.git_pct  ?? 0,
    fitPct:       c.fitPct       ?? c.fitValue      ?? c.fit_pct  ?? 0,
    gitPct:       c.gitPct       ?? c.gitValue      ?? c.git_pct  ?? 0,
    withExtraBed: c.withExtraBed ?? c.with_extra_bed ?? false,
  }));
}

function normalizePaymentConditions(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  arr = unwrapArray(arr);
  return arr.map(p => ({
    event:              p.event              ?? 'invoice_date',
    daysAfterInvoice:   p.daysAfterInvoice   ?? p.days_after_invoice   ?? 0,
    daysBeforeCheckIn:  p.daysBeforeCheckIn  ?? p.days_before_check_in  ?? 0,
    daysBeforeCheckOut: p.daysBeforeCheckOut ?? p.days_before_check_out ?? 0,
    note:               p.note               ?? '',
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
    chargePct:         t.chargePct         ?? t.chargeValue         ?? 0,
    note:              t.note              ?? '',
  }));
}

function normalizeRateValidities(arr: any[]): any[] {
  if (!Array.isArray(arr)) return [];
  return arr.filter(v => v && typeof v === 'object').map(v => ({
    id:              v.id ?? '',
    validFrom:       v.validFrom ?? v.valid_from ?? '',
    validTo:         v.validTo   ?? v.valid_to   ?? '',
    checkInTime:     v.checkInTime  ?? null,
    checkOutTime:    v.checkOutTime ?? null,
    isTrekkingLodge: !!v.isTrekkingLodge,
    roomTypeRates:      v.roomTypeRates      ? normalizeRoomTypeRates(v.roomTypeRates)           : [],
    mealExtraServices:  v.mealExtraServices  ? normalizeMealServices(v.mealExtraServices)        : [],
    additionalProducts: v.additionalProducts ? normalizeAdditionalProducts(v.additionalProducts) : [],
    // Activity Supplier / Partner Inbound validities carry their own activity rates (or margin entry)
    ...(Array.isArray(v.activityVendorRates) ? { activityVendorRates: v.activityVendorRates } : {}),
  }));
}

function normalizeVendor(vendor: Vendor): Vendor {
  if (vendor.mealExtraServices)  vendor.mealExtraServices  = normalizeMealServices(vendor.mealExtraServices);
  if (vendor.additionalProducts) vendor.additionalProducts = normalizeAdditionalProducts(vendor.additionalProducts);
  if (vendor.roomTypeRates)      vendor.roomTypeRates      = normalizeRoomTypeRates(vendor.roomTypeRates);
  if (vendor.childPricing)       (vendor as any).childPricing = normalizeChildPricing((vendor as any).childPricing);
  if ((vendor as any).paymentConditions) (vendor as any).paymentConditions = normalizePaymentConditions((vendor as any).paymentConditions);
  if (vendor.cancellationPolicy) vendor.cancellationPolicy = normalizeCancellationPolicy(vendor.cancellationPolicy as any) as any;
  if ((vendor as any).rateValidities) (vendor as any).rateValidities = normalizeRateValidities((vendor as any).rateValidities);

  if ((vendor as any).hotelRooms) {
    (vendor as any).hotelRooms = unwrapArray((vendor as any).hotelRooms).map((r: any) => ({
      name:     r.name     ?? '',
      quantity: r.quantity ?? 1,
    }));
  }

  if (!vendor.agentPricing && (vendor as any).marketPricing) {
    vendor.agentPricing = (vendor as any).marketPricing;
  }
  return vendor;
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class VendorService {
  constructor(
    @InjectRepository(Vendor)             private vendorRepo:       Repository<Vendor>,
    @InjectRepository(VendorCategory)     private categoryRepo:     Repository<VendorCategory>,
    @InjectRepository(VendorPartnerGroup) private partnerGroupRepo: Repository<VendorPartnerGroup>,
    @InjectRepository(VendorChangeLog)    private changeLogRepo:    Repository<VendorChangeLog>,
    private readonly contractScheduler: VendorContractScheduler,
  ) {}

  // ── Read methods ──────────────────────────────────────────────────────────

  async list(query: VendorQueryDto = {}): Promise<{ data: Vendor[]; total: number; page: number; limit: number }> {
    const page  = Math.max(1, query.page  ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));

    // ── Step 1: paginate IDs only (no join) ──────────────────────────────────
    // TypeORM has a known bug where .skip()/.take() combined with
    // leftJoinAndSelect generates a broken subquery for ORDER BY.
    // Fix: paginate IDs first, then fetch full entities by ID in a second query.
    const idQb = this.vendorRepo
      .createQueryBuilder('v')
      .select('v.id', 'id')
      .where('v.deleted_at IS NULL')
      .orderBy('v.created_at', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit);

    if (query.fiscalYearId) idQb.andWhere('v.fiscal_year_id = :fyId',  { fyId: query.fiscalYearId });
    if (query.categoryId)   idQb.andWhere('v.category_id = :cid',      { cid: query.categoryId });
    if (query.status)       idQb.andWhere('v.status = :status',        { status: query.status });
    if (query.tier)         idQb.andWhere('v.tier = :tier',            { tier: query.tier });
    if (query.search) {
      idQb.andWhere(
        '(v.name ILIKE :q OR v.code ILIKE :q OR v.city ILIKE :q)',
        { q: `%${query.search}%` },
      );
    }

    // ── Step 2: count total (reuse same filters) ─────────────────────────────
    const countQb = this.vendorRepo
      .createQueryBuilder('v')
      .where('v.deleted_at IS NULL');

    if (query.fiscalYearId) countQb.andWhere('v.fiscal_year_id = :fyId', { fyId: query.fiscalYearId });
    if (query.categoryId)   countQb.andWhere('v.category_id = :cid',     { cid: query.categoryId });
    if (query.status)       countQb.andWhere('v.status = :status',       { status: query.status });
    if (query.tier)         countQb.andWhere('v.tier = :tier',           { tier: query.tier });
    if (query.search) {
      countQb.andWhere(
        '(v.name ILIKE :q OR v.code ILIKE :q OR v.city ILIKE :q)',
        { q: `%${query.search}%` },
      );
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
    const vendors = await this.vendorRepo
      .createQueryBuilder('v')
      .leftJoinAndSelect('v.category', 'cat')
      .where('v.id IN (:...ids)', { ids })
      .orderBy('v.created_at', 'DESC')
      .getMany();

    return { data: vendors.map(normalizeVendor), total, page, limit };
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
    return rows.map(r => ({
      categoryId:   r.categoryId,
      categoryName: r.categoryName,
      count:        Number(r.count),
    }));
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
      partnerGroup = await this.partnerGroupRepo.findOne({ where: { id: vendor.partnerGroupId } });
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

  // ── CRUD with audit logging ───────────────────────────────────────────────

  async create(dto: CreateVendorDto, userId?: string | null): Promise<Vendor> {
    const category = await this.categoryRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) throw new NotFoundException('Category not found');

    const code         = await this.generateCode(category.name);
    const agentPricing = (dto as any).agentPricing ?? (dto as any).marketPricing ?? undefined;

    const vendor = this.vendorRepo.create({
      ...dto,
      fiscalYearId: (dto as any).fiscalYearId ?? null,
      agentPricing,
      code,
      name:   dto.name?.trim() || `TRN-${code}`,
      status: (dto.status ?? 'pending') as VendorStatus,
      tier:   (dto.tier   ?? 'Primary') as VendorTier,
    });
    const saved   = await this.vendorRepo.save(vendor);
    const created = await this.findOne(saved.id);

    await this.writeLog({
      vendorId:     created.id,
      changedBy:    userId ?? null,
      changeType:   VendorChangeType.CREATE,
      changes:      [],
      previousData: null,
      newData:      sanitizeVendorSnapshot(created as any),
    });

    return created;
  }

  async importFromFiscalYear(
    sourceFiscalYearId: string,
    targetFiscalYearId: string,
  ): Promise<{ imported: number }> {
    const sources = await this.vendorRepo.find({
      where: { fiscalYearId: sourceFiscalYearId },
      relations: ['category'],
      withDeleted: false,
    });

    if (sources.length === 0) return { imported: 0 };

    let imported = 0;
    for (const src of sources) {
      const newCode = await this.generateCode(src.category?.name ?? 'Vendor');
      const { id: _id, createdAt: _ca, updatedAt: _ua, deletedAt: _da, code: _code, ...rest } = src;
      const copy = this.vendorRepo.create({
        ...rest,
        fiscalYearId: targetFiscalYearId,
        code:         newCode,
        status:       'pending' as VendorStatus,
      });
      await this.vendorRepo.save(copy);
      imported++;
    }

    return { imported };
  }

  async update(id: string, dto: UpdateVendorDto, userId?: string | null): Promise<Vendor> {
    const before      = await this.findOne(id);
    const oldSnapshot = sanitizeVendorSnapshot(before as any);

    const agentPricing = (dto as any).agentPricing ?? (dto as any).marketPricing ?? (before as any).agentPricing;
    Object.assign(before, dto, { agentPricing });
    const saved   = await this.vendorRepo.save(before);
    const updated = await this.findOne(saved.id);

    const newSnapshot = sanitizeVendorSnapshot(updated as any);
    const changes     = compareEntities(oldSnapshot, newSnapshot);

    if (changes.length > 0) {
      await this.writeLog({
        vendorId:     id,
        changedBy:    userId ?? null,
        changeType:   VendorChangeType.UPDATE,
        changes,
        previousData: oldSnapshot,
        newData:      newSnapshot,
      });
    }

    if (dto.contractEnd !== undefined) {
      await this.contractScheduler.checkContractForVendor(updated).catch(err =>
        console.error('Contract notification error after update:', err),
      );
    }

    return updated;
  }

  async propagateGroupMargins(
    groupId: string,
    _fitMargin: number,
    _gitMargin: number,
    _commissionMargin: number,
  ): Promise<void> {
    await this.vendorRepo
      .createQueryBuilder()
      .update(Vendor)
      .set({})
      .where('partner_group_id = :groupId', { groupId })
      .execute();
  }

  async remove(id: string, userId?: string | null): Promise<void> {
    const vendor      = await this.findOne(id);
    const oldSnapshot = sanitizeVendorSnapshot(vendor as any);

    /**
     * Must use softRemove(entity) instead of softDelete(id).
     * softDelete() goes through the QueryBuilder path and does NOT fire
     * TypeORM subscriber hooks (afterSoftRemove). softRemove() uses the
     * entity-manager path and DOES fire the hook, which is what
     * AuditLogSubscriber listens to for logging DELETE actions.
     */
    await this.vendorRepo.softRemove(vendor);

    await this.writeLog({
      vendorId:     id,
      changedBy:    userId ?? null,
      changeType:   VendorChangeType.DELETE,
      changes:      [],
      previousData: oldSnapshot,
      newData:      null,
    });
  }

  // ── Revert ────────────────────────────────────────────────────────────────

  /**
   * Reverts a vendor to the snapshot stored in a specific change-log entry.
   *
   * - UPDATE log → restore `previousData` (the state before that edit)
   * - DELETE log → un-delete the vendor and restore `previousData`
   * - CREATE log → not reversible via this endpoint (use delete instead)
   *
   * A new REVERT change-log entry is written so the revert itself is audited.
   */
  async revertToLog(
    vendorId: string,
    logId:    string,
    userId?:  string | null,
  ): Promise<Vendor> {
    // 1. Load the log entry
    const log = await this.changeLogRepo.findOne({ where: { id: logId, vendorId } });
    if (!log) throw new NotFoundException('Change-log entry not found');

    if (log.changeType === VendorChangeType.CREATE) {
      throw new BadRequestException(
        'Cannot revert a CREATE log — the vendor would be deleted. Use the delete endpoint instead.',
      );
    }

    const snapshot = log.previousData;
    if (!snapshot) {
      throw new BadRequestException('This log entry has no previous snapshot to revert to.');
    }

    // 2. If this was a DELETE log, restore the soft-deleted row first
    if (log.changeType === VendorChangeType.DELETE) {
      await this.vendorRepo.restore(vendorId);
    }

    // 3. Load current state for the diff (may have just been restored)
    let current: Vendor;
    try {
      current = await this.findOne(vendorId);
    } catch {
      throw new NotFoundException('Vendor not found even after restore attempt.');
    }
    const beforeRevertSnapshot = sanitizeVendorSnapshot(current as any);

    // 4. Strip fields that must not be overwritten from the snapshot
    const {
      id: _id,
      code: _code,
      createdAt: _ca,
      updatedAt: _ua,
      deletedAt: _da,
      category:  _cat,
      ...restorable
    } = snapshot as any;

    // 5. Apply the snapshot
    Object.assign(current, restorable);
    const saved    = await this.vendorRepo.save(current);
    const reverted = await this.findOne(saved.id);

    // 6. Compute what changed in this revert
    const afterRevertSnapshot = sanitizeVendorSnapshot(reverted as any);
    const changes             = compareEntities(beforeRevertSnapshot, afterRevertSnapshot);

    // 7. Write a REVERT audit log (stored as UPDATE type, flagged in newData)
    await this.writeLog({
      vendorId:     vendorId,
      changedBy:    userId ?? null,
      changeType:   VendorChangeType.UPDATE,
      changes,
      previousData: beforeRevertSnapshot,
      newData:      {
        ...afterRevertSnapshot,
        __revertOf: logId,
        __revertedAt: new Date().toISOString(),
      },
    });

    return reverted;
  }

  // ── Change-log read API ───────────────────────────────────────────────────

  async getRecentChangeLogs(vendorId: string, limit = 5): Promise<VendorChangeLog[]> {
    return this.changeLogRepo.find({
      where:     { vendorId },
      order:     { createdAt: 'DESC' },
      take:      limit,
      relations: ['changedByUser'],
    });
  }

  async getChangeLogs(
    vendorId: string,
    query: VendorChangeLogQueryDto,
  ): Promise<PaginatedChangeLogs<VendorChangeLog>> {
    const { page = 1, limit = 20, changeType, startDate, endDate } = query;

    const qb = this.changeLogRepo
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.changedByUser', 'user')
      .where('log.vendor_id = :vendorId', { vendorId })
      .orderBy('log.createdAt', 'DESC');

    if (changeType) qb.andWhere('log.change_type = :changeType', { changeType });
    if (startDate)  qb.andWhere('log.createdAt >= :startDate', { startDate: new Date(startDate) });
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('log.createdAt <= :endDate', { endDate: end });
    }

    const total = await qb.getCount();
    const data  = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async writeLog(payload: {
    vendorId:     string;
    changedBy:    string | null;
    changeType:   VendorChangeType;
    changes:      VendorChangeLog['changes'];
    previousData: Record<string, any> | null;
    newData:      Record<string, any> | null;
  }): Promise<void> {
    const log = this.changeLogRepo.create(payload);
    await this.changeLogRepo.save(log).catch((err) =>
      console.error('[VendorChangeLog] Failed to persist audit entry:', err),
    );
  }

  private async generateCode(categoryName: string): Promise<string> {
    const prefix = CATEGORY_PREFIXES[categoryName] ?? 'MSC';

    const base = await this.vendorRepo
      .createQueryBuilder('v')
      .leftJoin('v.category', 'cat')
      .where('cat.name = :name', { name: categoryName })
      .withDeleted()
      .getCount();

    let seq      = base + 1;
    const MAX_TRIES = 200;

    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
      const exists    = await this.vendorRepo.findOne({
        where:       { code: candidate },
        withDeleted: true,
      });
      if (!exists) return candidate;
      seq++;
    }

    return `${prefix}-${Date.now()}`;
  }
}