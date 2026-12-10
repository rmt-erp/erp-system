import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { User, hasSuperAdminRole } from '@app/auth';
import { Brand, Company } from '@app/settings';
import { ExtraSale, ExtraSalePax } from '../entities/extra-sales.entity';
import { CreateExtraSaleDto } from '../dto/create-extra-sale.dto';
import { Booking, BookingPaxDetail, BookingStatus } from '../entities/booking.entity';
import { Itinerary } from '../../itinerary/entities/itinerary.entity';
import { GuideStaffMember } from '../../inventory/entities/inventory.entity';
import { BookingSupplierStatusService } from './booking-supplier-status.service';
import { SupplierType, SupplierBookingStatusValue } from '../entities/booking-supplier-status.entity';
import { paxNameFields } from '../utils/pax-name.util';

export interface ExtraSaleListQuery {
  search?: string;
  year?: number;
  page?: number;
  limit?: number;
}

/** One booking in the QT-number search dropdown. */
export interface ExtraSaleBookingHit {
  id: string;
  bookingNumber: string;
  fileName: string | null;
  agentName: string | null;
  customerName: string | null;
  departureDate: string | null;
  returnDate: string | null;
}

/** Everything the form pulls from a booking once its QT number is selected. */
export interface ExtraSaleBookingDetail extends ExtraSaleBookingHit {
  paxSize: number;
  pax: { id: string; label: string; name: string }[];
  /** True when the booking's itinerary includes a tour leader. */
  hasTourLeader: boolean;
  /** The person assigned as tour leader ('' when the booking has a leader but nobody is assigned yet). */
  tourLeaderName: string;
}

/** "2026-01-03" from a `date` column, whether the driver hands back a string or a Date. */
function ymd(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v));
  return m ? m[1] : null;
}

/** `iso` (yyyy-MM-dd) plus `n` whole days, with no time-zone drift. */
function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Where an extra sale opens (see ExtraSalesService#open). */
export interface ExtraSaleOpenTarget {
  /** The booking whose page to open: the linked QT booking, or the extra sale's own companion booking. */
  bookingId: string;
  /** True when the extra sale has no QT booking — its own companion booking IS the page. */
  standalone: boolean;
  /** The companion booking that holds the extra sale's itinerary. */
  extraBookingId: string;
}

/** Same loose match as `isSalesDepartment` in the front end (hooks/use-is-sales.ts) — keep the two in step. */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/**
 * Extra Sales (nav → Extra Sales).
 * Phase 1: list. Phase 2: lookups for the Create form. Phase 4: saving an extra sale with its EX number
 * (027EX0001, 027EX0002, …).
 */
@Injectable()
export class ExtraSalesService {
  constructor(
    @InjectRepository(ExtraSale)
    private readonly repo: Repository<ExtraSale>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Brand)
    private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(GuideStaffMember)
    private readonly guideRepo: Repository<GuideStaffMember>,
    @InjectRepository(Itinerary)
    private readonly itineraryRepo: Repository<Itinerary>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly supplierStatus: BookingSupplierStatusService,
  ) {}

  async list(query: ExtraSaleListQuery) {
    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(200, Math.max(1, Math.floor(Number(query.limit)) || 25));

    const qb = this.repo.createQueryBuilder('x');

    const search = (query.search ?? '').trim();
    if (search) {
      qb.andWhere(
        `(x.exNumber ILIKE :q OR x.qtNumber ILIKE :q OR x.fileNumber ILIKE :q OR x.paxGroupName ILIKE :q
          OR x.agentName ILIKE :q OR x.companyName ILIKE :q OR x.tourLeader ILIKE :q)`,
        { q: `%${search}%` },
      );
    }
    const year = Math.floor(Number(query.year));
    if (Number.isFinite(year) && year > 0) qb.andWhere('x.year = :year', { year });

    qb.orderBy('x.createdAt', 'DESC').addOrderBy('x.exNumber', 'DESC').skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }

  /** Years that have at least one extra sale (newest first) — fills the Year filter. */
  async years(): Promise<number[]> {
    const rows = await this.repo
      .createQueryBuilder('x')
      .select('DISTINCT x.year', 'year')
      .orderBy('x.year', 'DESC')
      .getRawMany<{ year: number }>();
    return rows.map((r) => Number(r.year));
  }

  // ── Create (Phase 4) ───────────────────────────────────────────────────────

  /** Only the Sales department and the Super Admin may create an extra sale (the UI hides the button too). */
  private async assertMayCreate(user: { id?: string; roles?: string[] } | null | undefined): Promise<void> {
    if (hasSuperAdminRole(user?.roles)) return;
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    if (!isSalesDepartment(dbUser?.department ?? null)) {
      throw new ForbiddenException('Only the Sales department and the Super Admin can create extra sales');
    }
  }

  /**
   * Saves an extra sale and gives it the next EX number of its year: `027EX0001` = last 3 digits of the year + EX +
   * a 4-digit sequence that restarts every year — the same scheme as the QT numbers.
   *
   * Everything that can be worked out on the server IS: when a booking is chosen its QT number, file, agent, tour
   * leader and pax come from the booking, and the pax count and total are calculated here, so a tampered request
   * cannot save a wrong total.
   */
  async create(dto: CreateExtraSaleDto, user: { id?: string; roles?: string[]; firstName?: string; lastName?: string; email?: string } | null | undefined): Promise<ExtraSale> {
    await this.assertMayCreate(user);

    const brand = await this.brandRepo.findOne({ where: { id: dto.brandId } });
    if (!brand || !brand.isActive) throw new BadRequestException('Choose an active company');

    let qtNumber: string | null = null;
    let fileNumber = (dto.fileNumber ?? '').trim() || null;
    let agentName = (dto.agentName ?? '').trim() || null;
    let tourLeader = (dto.tourLeader ?? '').trim() || 'None';
    let paxCount: number | null = dto.paxCount ?? null;
    let paxList: ExtraSalePax[];
    let served: number;

    if (dto.bookingId) {
      const booking = await this.bookingDetail(dto.bookingId);
      if (!booking) throw new NotFoundException('Booking not found');
      qtNumber = booking.bookingNumber;
      fileNumber = booking.fileName ?? fileNumber;
      agentName = booking.agentName ?? agentName;
      tourLeader = booking.hasTourLeader ? booking.tourLeaderName || 'Tour Leader' : 'None';
      paxCount = booking.paxSize > 0 ? booking.paxSize : null;
      if (booking.pax.length > 0) {
        const wanted = new Set(dto.selectedPaxIds ?? []);
        const chosen = booking.pax.filter((p) => wanted.has(p.id));
        if (chosen.length === 0) throw new BadRequestException('Select at least one pax for this service');
        paxList = chosen.map((p) => ({ id: p.id, label: p.label, name: p.name }));
        served = chosen.length;
      } else {
        paxList = [];
        served = Math.max(1, booking.paxSize || 1);
      }
    } else {
      if (!agentName) throw new BadRequestException('Choose RMT or FIT as the agent');
      const forms = Array.isArray(dto.paxList) ? dto.paxList : [];
      if (forms.length === 0) throw new BadRequestException('Add the pax details');
      paxList = forms.map((p, i) => {
        const name = String((p as any)?.paxName ?? '').trim();
        if (!name) throw new BadRequestException(`Pax ${i + 1}: first name is required`);
        return { ...(p as object), name } as ExtraSalePax;
      });
      served = paxList.length;
      paxCount = paxCount ?? served;
    }

    const price = Math.round(Number(dto.price) * 100) / 100;
    const perPerson = dto.priceBasis === 'per_person';
    const total = Math.round((perPerson ? price * served : price) * 100) / 100;
    if (perPerson) paxList = paxList.map((p) => ({ ...p, price }));

    const createdByName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || null;
    const yearPrefix = String(dto.year % 1000).padStart(3, '0');

    // The EX number is "highest used + 1" for the year. The year's advisory lock makes two people saving at the same
    // moment queue up instead of both reading the same highest number; the UNIQUE constraint is the safety net.
    return this.repo.manager.transaction(async (em) => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`extra_sales_ex_${dto.year}`]);
      const prefix = `${yearPrefix}EX`;
      const row = await em
        .getRepository(ExtraSale)
        .createQueryBuilder('x')
        .withDeleted()
        .select(`MAX(CAST(SUBSTRING(x.exNumber FROM ${prefix.length + 1}) AS BIGINT))`, 'maxSeq')
        .where('x.exNumber ~ :pattern', { pattern: `^${prefix}[0-9]{1,15}$` })
        .getRawOne();
      const parsed = row?.maxSeq != null ? Number(row.maxSeq) : NaN;
      const nextSeq = Number.isNaN(parsed) ? 1 : parsed + 1;
      const exNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;

      const entity = em.getRepository(ExtraSale).create({
        exNumber,
        year: dto.year,
        bookingId: dto.bookingId ?? null,
        qtNumber,
        brandId: brand.id,
        companyName: brand.name,
        serviceDate: dto.serviceDate,
        paxGroupName: dto.paxGroupName.trim(),
        fileNumber,
        agentName,
        tourLeader,
        paxCount,
        serviceItems: dto.serviceItems as any,
        serviceDays: Array.isArray(dto.serviceDays) ? (dto.serviceDays as any[]) : [],
        priceBasis: dto.priceBasis,
        currency: dto.currency,
        unitPrice: price,
        totalAmount: total,
        paxList,
        review: (dto.review ?? '').trim() || null,
        paymentCollectionBy: (dto.paymentCollectionBy ?? '').trim() || null,
        allowancePayable: dto.allowancePayable ?? null,
        allowancePaidDate: dto.allowancePaidDate ?? null,
        commissionPayable: dto.commissionPayable ?? null,
        commissionPayableDate: dto.commissionPayableDate ?? null,
        commissionTourLeader: (dto.commissionTourLeader ?? '').trim() || null,
        status: 'booked',
        createdBy: user?.id ?? null,
        createdByName,
      });
      const saved = await em.getRepository(ExtraSale).save(entity);
      // The companion booking that gives this extra sale its itinerary page. Created in the same transaction, so an
      // extra sale never exists without it (and a failure here rolls the whole save back — no half-saved sale).
      const companion = await this.createCompanionBooking(em, saved, saved.bookingId ? null : (user?.id ?? null));
      saved.extraBookingId = companion.id;
      return em.getRepository(ExtraSale).save(saved);
    });
  }

  // ── Itinerary page of an extra sale (companion booking) ───────────────────

  /**
   * Builds the booking record behind an extra sale: a service-only booking whose number is the EX number, holding the
   * itinerary day(s) of the sale. That is what lets the normal booking pages (Pax Detail, Itinerary table, Edit, Amend,
   * Additional booking, PDF …) work for an extra sale without any second copy of them.
   *
   *   • With a QT booking: the booking's agent / creator are copied, so everyone who can work the QT booking can work
   *     its extra itinerary, and the chosen pax are copied from the booking.
   *   • Without one: the pax forms typed in step 2 become the pax details, and the creator owns it.
   */
  private async createCompanionBooking(em: EntityManager, sale: ExtraSale, createdByOverride: string | null): Promise<Booking> {
    const parent = sale.bookingId ? await em.getRepository(Booking).findOne({ where: { id: sale.bookingId } }) : null;

    // The days: the real itinerary days when the form sent them; otherwise (an extra sale saved before itinerary days
    // were kept) one plain day that names the services, so the page still opens.
    const rawDays: any[] = Array.isArray(sale.serviceDays) ? sale.serviceDays : [];
    const emptyDay = (n: number, title: string | null) => ({
      dayNumber: n,
      title,
      activities: [],
      notes: null,
      hotelSelections: [],
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
      activitySupplierSelections: [],
      images: [],
    });
    const names = (sale.serviceItems ?? []).map((i) => i?.name).filter(Boolean).join(' + ');
    const days = rawDays.length > 0
      ? rawDays.map((d, i) => ({ ...d, dayNumber: i + 1 }))
      : [emptyDay(1, names || 'Extra service')];

    // Pax of the booking page.
    const listed = Array.isArray(sale.paxList) ? sale.paxList : [];
    let paxDetails: BookingPaxDetail[];
    if (parent) {
      const wanted = new Set(listed.map((p) => String((p as any)?.id ?? '')).filter(Boolean));
      paxDetails = (Array.isArray(parent.paxDetails) ? parent.paxDetails : []).filter((p) => wanted.has(p.id));
    } else {
      paxDetails = listed.map((p: any, i: number) => ({
        id: p?.id || `pax-${i + 1}`,
        label: p?.label || String(i + 1),
        ...paxNameFields({ ...p, paxName: p?.paxName ?? p?.name }),
        email: p?.email ?? null,
        nationality: p?.nationality ?? null,
        gender: p?.gender ?? '',
        dob: p?.dob ?? null,
        passportNo: p?.passportNo ?? null,
        passportExpiry: p?.passportExpiry ?? null,
        dietaryRestriction: p?.dietaryRestriction ?? null,
        maritalStatus: p?.maritalStatus ?? null,
        flightDate: p?.flightDate ?? null,
        flightTime: p?.flightTime ?? null,
        flightNumber: p?.flightNumber ?? null,
        departureFlightDate: p?.departureFlightDate ?? null,
        departureFlightTime: p?.departureFlightTime ?? null,
        departureFlightNumber: p?.departureFlightNumber ?? null,
        roomTypeId: p?.roomTypeId ?? null,
        roomTypeName: p?.roomTypeName ?? null,
      }));
    }
    const served = Math.max(1, paxDetails.length || sale.paxCount || parent?.paxSize || 1);

    const serviceDate = ymd(sale.serviceDate) ?? new Date().toISOString().slice(0, 10);
    const returnDate = addDaysIso(serviceDate, Math.max(0, days.length - 1));

    // What the sale comes to, as one costing line, so the Invoice / Cost tabs of the booking page show it.
    const total = Number(sale.totalAmount) || 0;
    const costing = {
      lines: [
        {
          category: 'custom' as const,
          dayNumber: 1,
          label: `Extra sale ${sale.exNumber}`,
          currency: sale.currency,
          unitPrice: Number(sale.unitPrice) || 0,
          quantity: sale.priceBasis === 'per_person' ? served : 1,
          total,
        },
      ],
      totalsByCurrency: { [sale.currency]: total } as Record<string, number>,
      groupSize: served,
      generatedAt: new Date().toISOString(),
    };

    const repo = em.getRepository(Booking);
    const booking = repo.create({
      bookingNumber: sale.exNumber,
      sourceType: 'service',
      bookingType: 'standard',
      itineraryId: null,
      itineraryIds: [],
      packages: [],
      itinerarySnapshot: days,
      itineraryTitle: 'Extra Sale',
      destination: null,
      agentId: parent?.agentId ?? null,
      agentName: sale.agentName,
      bookingFileName: sale.fileNumber,
      customerName: sale.paxGroupName,
      departureDate: serviceDate as unknown as Date,
      returnDate: returnDate as unknown as Date,
      adultsCount: served,
      childrenCount: 0,
      infantsCount: 0,
      paxSize: served,
      paxDetails,
      roomAssignments: [],
      costing,
      originalCosting: costing,
      addedItems: {},
      totalAmount: total,
      balanceAmount: total,
      currency: sale.currency,
      status: BookingStatus.DRAFT,
      pdfIntro: `Dear ${sale.paxGroupName ?? 'Guest'},\n\nPlease find the details of your extra service below.`,
      pdfOutro: 'We look forward to hosting you. Please reach out with any questions.',
      pdfDayOverrides: {},
      showCostingInPdf: true,
      notes: sale.review ?? null,
      // With a QT booking the extra itinerary belongs to that booking's owner (so whoever can open the QT booking can
      // open it too); a stand-alone extra sale belongs to whoever created it.
      createdBy: (parent?.createdBy ?? createdByOverride ?? sale.createdBy ?? null) as string,
    });
    return repo.save(booking);
  }

  /**
   * Makes sure an extra sale has its companion booking — extra sales saved before the companion existed get theirs the
   * first time they are opened. Locked per row, so two people opening the same old extra sale at once get ONE booking.
   */
  private async ensureCompanion(id: string): Promise<ExtraSale> {
    return this.repo.manager.transaction(async (em) => {
      const sale = await em.getRepository(ExtraSale).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!sale) throw new NotFoundException('Extra sale not found');
      if (sale.extraBookingId) {
        const exists = await em.getRepository(Booking).findOne({ where: { id: sale.extraBookingId }, withDeleted: true, select: ['id'] });
        if (exists) return sale;
      }
      const companion = await this.createCompanionBooking(em, sale, sale.createdBy);
      sale.extraBookingId = companion.id;
      return em.getRepository(ExtraSale).save(sale);
    });
  }

  /** Every extra sale linked to this QT booking, oldest first (the booking's "Extra itinerary" tab). */
  async byBooking(bookingId: string): Promise<ExtraSale[]> {
    const rows = await this.repo.find({ where: { bookingId }, order: { createdAt: 'ASC', exNumber: 'ASC' } });
    const out: ExtraSale[] = [];
    for (const r of rows) out.push(r.extraBookingId ? r : await this.ensureCompanion(r.id));
    return out;
  }

  /** The extra sale a companion booking belongs to, or null for any other booking. */
  async byExtraBooking(bookingId: string): Promise<ExtraSale | null> {
    return (await this.repo.findOne({ where: { extraBookingId: bookingId } })) ?? null;
  }

  /** Where an extra sale opens: the linked QT booking (Extra itinerary tab), or its own booking-style page. */
  async open(id: string): Promise<ExtraSaleOpenTarget> {
    const sale = await this.ensureCompanion(id);
    return {
      bookingId: sale.bookingId ?? (sale.extraBookingId as string),
      standalone: !sale.bookingId,
      extraBookingId: sale.extraBookingId as string,
    };
  }

  // ── Create-form lookups (Phase 2) ──────────────────────────────────────────

  /**
   * Company dropdown (active brands from Settings → Company / Brands, grouped under their legal company)
   * and the Group / Tour Leader dropdown (guides from Inventory). Served from here so a Sales user needs no
   * Settings or Inventory permission just to fill in the form.
   */
  async formLookups() {
    const [brands, companies, guides] = await Promise.all([
      this.brandRepo.find({ where: { isActive: true }, order: { name: 'ASC' } }),
      this.companyRepo.find(),
      this.guideRepo.find({ where: { isActive: true }, order: { guideName: 'ASC' } }).catch(() => [] as GuideStaffMember[]),
    ]);
    const companyName = new Map(companies.map((c) => [c.id, c.legalName]));
    const guideNames = [...new Set(guides.map((g) => (g.guideName ?? '').trim()).filter(Boolean))];
    return {
      brands: brands.map((b) => ({
        id: b.id,
        name: b.name,
        companyId: b.companyId,
        companyName: companyName.get(b.companyId) ?? null,
      })),
      guides: guideNames,
      // For "Commission payable TL": only the guides whose role is a leader role (same rule as tourLeaderFor).
      tourLeaders: [
        ...new Set(
          guides
            .filter((g) => /leader|ceo|escort/i.test(g.roleName ?? ''))
            .map((g) => (g.guideName ?? '').trim())
            .filter(Boolean),
        ),
      ],
    };
  }

  /** QT-number search: type any part of the number, file name or customer and pick the booking. */
  async searchBookings(q: string): Promise<ExtraSaleBookingHit[]> {
    const needle = (q ?? '').trim().slice(0, 60);
    if (needle.length < 2) return [];
    const rows = await this.bookingRepo
      .createQueryBuilder('b')
      .where(`b.bookingNumber IS NOT NULL AND b.bookingNumber <> ''`)
      .andWhere(`(b.bookingNumber ILIKE :q OR b.bookingFileName ILIKE :q OR b.customerName ILIKE :q)`, { q: `%${needle}%` })
      .orderBy('b.bookingNumber', 'DESC')
      .take(10)
      .getMany();
    return rows.map((b) => this.toHit(b));
  }

  /** One booking with the details the form copies from it (pax names, agent, file number, tour leader, trip dates). */
  async bookingDetail(id: string): Promise<ExtraSaleBookingDetail | null> {
    const b = await this.bookingRepo.findOne({ where: { id } });
    if (!b) return null;
    const pax = (Array.isArray(b.paxDetails) ? b.paxDetails : [])
      .map((p, i) => ({
        id: p?.id || `pax-${i + 1}`,
        label: p?.label || String(i + 1),
        name: (p?.paxName ?? '').toString().trim(),
      }))
      .filter((p) => p.name);
    const leader = await this.tourLeaderFor(b);
    return {
      ...this.toHit(b),
      paxSize: Number(b.paxSize) || pax.length || 0,
      pax,
      hasTourLeader: leader.has,
      tourLeaderName: leader.name,
    };
  }

  private toHit(b: Booking): ExtraSaleBookingHit {
    return {
      id: b.id,
      bookingNumber: b.bookingNumber,
      fileName: (b.bookingFileName ?? '').trim() || null,
      agentName: (b.agentName ?? '').trim() || null,
      customerName: (b.customerName ?? '').trim() || null,
      departureDate: ymd(b.departureDate),
      returnDate: ymd(b.returnDate),
    };
  }

  /**
   * Does the booking have a tour leader, and who is it? Same rule the Final vendor e-mail uses: the booking's
   * itinerary says whether a leader is included, and the person is the guide assigned to a leader / CEO / escort
   * guide line (Itinerary table → Guide). Never throws — a lookup problem simply reads as "no leader".
   */
  private async tourLeaderFor(booking: Booking): Promise<{ has: boolean; name: string }> {
    try {
      const ids = [...new Set([...(booking.itineraryIds ?? []), ...(booking.itineraryId ? [booking.itineraryId] : [])])];
      if (ids.length === 0) return { has: false, name: '' };
      const itineraries = await this.itineraryRepo.find({ where: { id: In(ids) }, select: ['id', 'hasTourLeader'] });
      if (!itineraries.some((i) => i.hasTourLeader)) return { has: false, name: '' };

      const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
      const rows = (await this.supplierStatus.list(booking.id)).filter((r) => r.supplierType === SupplierType.GUIDE);
      const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
      const picks: { roleName: string; assigned: string }[] = [];
      days.forEach((day, idx) => {
        const dayNumber: number = day?.dayNumber ?? idx + 1;
        const rowsForDay = rows.filter((r) => r.dayNumber === dayNumber);
        (day?.guideSelections ?? []).forEach((g: any, i: number) => {
          const row = rowsForDay[i];
          const saved = row && row.status !== SupplierBookingStatusValue.CANCELLED ? (row.supplierName ?? '').trim() : '';
          const assigned = saved && norm(saved) !== norm(g?.serviceName) ? saved : '';
          picks.push({ roleName: (g?.roleName ?? '').toString().trim(), assigned });
        });
      });
      const isLeaderRole = (p: { roleName: string }) => /leader|ceo|escort/i.test(p.roleName);
      const pick = picks.find((p) => isLeaderRole(p) && p.assigned) ?? picks.find((p) => p.assigned) ?? null;
      return { has: true, name: pick?.assigned ?? '' };
    } catch {
      return { has: false, name: '' };
    }
  }
}