import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { TaskSection, TASK_SECTION_LABEL, departmentOwnsSection } from '../utils/task-section.util';
import {
  BookingSupplierStatus,
  SupplierType,
  SupplierBookingStatusValue,
} from '../entities/booking-supplier-status.entity';
import { Booking } from '../entities/booking.entity';
import { Service } from '../../services/entities/service.entity';
import { BookingRevision } from '../entities/booking-revision.entity';
import { isReadyToConfirm } from '../utils/booking-confirm-readiness.util';
import { CreateSupplierStatusDto, UpdateSupplierStatusDto, UpdateTransportPickupTimeDto } from '../dto/supplier-status.dto';
import { BookingStatus } from '../entities/booking.entity';
import { BookingVendorInvoiceService } from './booking-vendor-invoice.service';
import { BookingSectionTaskAccessService } from './booking-section-task-access.service';
import { sectionOfSupplierType } from '../utils/vendor-invoice-lock.util';
import { describeMissingVehicle, findMissingVehicleNumbers, missingVehicleSlots, vehicleQty } from '../utils/booking-vehicle.util';
import { addDaysIso, dayDateOffset, toIsoDate } from '../utils/vendor-email-lines.util';
import { activeStayFinalization, nightHasPax, withoutStayFinalized, withStayFinalized } from '../utils/stay-finalize.util';

/**
 * Is this the Sales department? Matched loosely on its code and name, exactly like `isSalesDepartment` in the
 * front end (hooks/use-is-sales.ts) — keep the two in step.
 */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/** Where and when one transport status line runs (see BookingSupplierStatusService.transportLineContext). */
interface TransportLineContext {
  date: string | null;
  itineraryId: string | null;
  time: string;
}

@Injectable()
export class BookingSupplierStatusService {
  constructor(
    @InjectRepository(BookingSupplierStatus)
    private readonly repo: Repository<BookingSupplierStatus>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(BookingRevision)
    private readonly revisionRepo: Repository<BookingRevision>,
    private readonly invoices: BookingVendorInvoiceService,
    private readonly sectionTaskAccess: BookingSectionTaskAccessService,
  ) {}

  /** Which Itinerary-table section (and so which department) owns each kind of supplier line. */
  private static readonly SECTION_BY_SUPPLIER_TYPE: Record<SupplierType, TaskSection> = {
    [SupplierType.HOTEL]: 'stay',
    [SupplierType.TRANSPORT]: 'transport',
    [SupplierType.GUIDE]: 'guide',
    [SupplierType.FLIGHT]: 'flight',
  };

  /**
   * A supplier line's STATUS (Pending / Confirmed / Cancelled) may only be changed by the
   * department that owns that kind of supplier — e.g. hotel lines by Reservation, transport
   * lines by Transport. Admin-tier roles (Super Admin / Admin) keep an override. The booking's
   * creator (Sales) can no longer change it. A user who holds an OPEN task assigned from that
   * section's band of the booking's Itinerary table may change it too (for as long as the task is
   * open). Throws 403 otherwise.
   *
   * GUIDE lines are the exception: the guide and its status are worked by the Sales department (and the admin
   * tier) only — the Guide department and task holders can view them but not change them.
   */
  async assertMayChangeStatus(
    bookingId: string,
    id: string,
    user?: { id?: string; roles?: string[] } | null,
  ): Promise<void> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');
    if (hasAdminTierRole(user?.roles)) return;

    const section = BookingSupplierStatusService.SECTION_BY_SUPPLIER_TYPE[row.supplierType];
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    const dept = dbUser?.department ?? null;
    if (section === 'guide') {
      if (isSalesDepartment(dept)) return;
      throw new ForbiddenException('Only the Sales department can change the guide or the guide status of this line');
    }
    if (dept && departmentOwnsSection(dept, section)) return;
    // Assigned a task from this band of the Itinerary table → may work this band's lines on this booking.
    if (await this.sectionTaskAccess.holdsOpenTask(bookingId, user, section)) return;

    throw new ForbiddenException(
      `Only the ${TASK_SECTION_LABEL[section]} department can change the status of this line`,
    );
  }

  /**
   * Itinerary-table edits (PATCH …/itinerary-table/suppliers/:id). A line may be worked only by the department
   * that owns its section, an admin-tier role, or someone holding an open task of that band — the same rule as a
   * status change, applied to EVERY cell this route can touch (status, vehicle / road captain, guide) — and only
   * the cell that belongs to the line's kind: vehicles on a transport line, the guide on a guide line.
   */
  async assertMayWorkTableLine(
    bookingId: string,
    id: string,
    dto: { status?: unknown; supplierName?: unknown; vehicleAssignments?: unknown },
    user?: { id?: string; roles?: string[] } | null,
  ): Promise<void> {
    await this.assertMayChangeStatus(bookingId, id, user);
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');
    if (dto.vehicleAssignments !== undefined && row.supplierType !== SupplierType.TRANSPORT) {
      throw new BadRequestException('Vehicle numbers can only be set on a transport line');
    }
    if (dto.supplierName !== undefined && row.supplierType !== SupplierType.GUIDE) {
      throw new BadRequestException('The guide can only be changed on a guide line');
    }
  }

  /**
   * Who may change the pick-up time of a transport line: the Sales department and the admin tier (everyone else,
   * the Transport department included, can only view it). Only transport lines have a pick-up time.
   */
  async assertMayWorkPickupTime(
    bookingId: string,
    id: string,
    user?: { id?: string; roles?: string[] } | null,
  ): Promise<void> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');
    if (!hasAdminTierRole(user?.roles)) {
      const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
      if (!isSalesDepartment(dbUser?.department ?? null)) {
        throw new ForbiddenException('Only the Sales department can change the pick-up time of this line');
      }
    }
    if (row.supplierType !== SupplierType.TRANSPORT) {
      throw new BadRequestException('A pick-up time can only be set on a transport line');
    }
  }

  /**
   * Saves the pick-up time of one transport line. Returns the saved row and the time the table showed before
   * (`previousPickupTime` from the caller, else the time saved on the line), so the change can be reported.
   */
  async setPickupTime(
    bookingId: string,
    id: string,
    dto: UpdateTransportPickupTimeDto,
    userId?: string,
  ): Promise<{ row: BookingSupplierStatus; previous: string | null }> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');
    const previous = dto.previousPickupTime ?? row.pickupTime ?? null;
    // null = reset: drop this booking's own time so the transport service's default applies again.
    row.pickupTime = dto.pickupTime ?? null;
    row.pickupTimeServiceId = dto.pickupTime && dto.serviceId ? String(dto.serviceId) : null;
    // A new pick-up time must not put a vehicle number of this line on the same time as another itinerary's trip.
    if (row.supplierType === SupplierType.TRANSPORT) await this.assertNoVehicleConflict(row, row.vehicleAssignments, true);
    row.updatedBy = userId ?? row.updatedBy;
    return { row: await this.repo.save(row), previous };
  }

  /**
   * Once the Reservation Manager approves a vendor's invoice, that vendor's lines on the booking
   * are frozen: no status, PNR, TTL, vehicle, note or name edits, and no deleting. Admin and
   * Super Admin pass. Guide lines have no vendor invoice and are never locked.
   */
  async assertRowUnlocked(bookingId: string, id: string, user?: { roles?: string[] } | null): Promise<void> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');
    const section = sectionOfSupplierType(row.supplierType);
    if (!section) return;
    await this.invoices.assertVendorUnlocked(bookingId, section, row.vendorId, row.supplierName, user);
  }

  /** A new line for a vendor whose invoice is already approved is blocked too (matched by name). */
  async assertNewLineAllowed(
    bookingId: string,
    supplierType: SupplierType,
    supplierName: string,
    user?: { roles?: string[] } | null,
  ): Promise<void> {
    const section = sectionOfSupplierType(supplierType);
    if (!section) return;
    await this.invoices.assertVendorUnlocked(bookingId, section, null, supplierName, user);
  }

  /** One supplier line (used to learn its status before a change, so the change can be reported). */
  async findLine(bookingId: string, id: string): Promise<BookingSupplierStatus | null> {
    return this.repo.findOne({ where: { id, bookingId } });
  }

  async list(bookingId: string): Promise<BookingSupplierStatus[]> {
    return this.repo.find({
      where: { bookingId },
      // `id` is only a tie-breaker so rows created in the same instant keep a stable order
      // (the booking itinerary pairs the Nth selection with the Nth row of its type/day).
      order: { supplierType: 'ASC', dayNumber: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
  }

  /**
   * Seeds one pending row per unique supplier (hotel/transport/guide/flight)
   * found in the booking's frozen itinerarySnapshot. Safe to call more than
   * once — rows already seeded from a given vendor+day+type are skipped, so
   * re-running after the itinerary changes only adds the new ones instead
   * of duplicating or overwriting statuses the office already confirmed.
   */
  async autoSeedFromItinerary(booking: Booking): Promise<BookingSupplierStatus[]> {
    const days: any[] = booking.itinerarySnapshot ?? [];
    if (!Array.isArray(days) || days.length === 0) return this.list(booking.id);

    const existing = await this.repo.find({ where: { bookingId: booking.id } });
    // Count-based: two selections of the same vendor on the same day need TWO
    // rows (one per selection), so only the missing ones are created.
    const have = new Map<string, number>();
    for (const e of existing) {
      const key = `${e.supplierType}:${e.vendorId ?? ''}:${e.dayNumber ?? ''}`;
      have.set(key, (have.get(key) ?? 0) + 1);
    }
    const need = new Map<string, number>();

    const toCreate: Partial<BookingSupplierStatus>[] = [];
    const pushIfNew = (row: Partial<BookingSupplierStatus>) => {
      const key = `${row.supplierType}:${row.vendorId ?? ''}:${row.dayNumber ?? ''}`;
      const n = (need.get(key) ?? 0) + 1;
      need.set(key, n);
      if (n <= (have.get(key) ?? 0)) return;
      toCreate.push(row);
    };

    for (const day of days) {
      const dayNumber = day.dayNumber ?? null;

      for (const h of day.hotelSelections ?? []) {
        pushIfNew({
          bookingId: booking.id,
          supplierType: SupplierType.HOTEL,
          supplierName: h.vendorName,
          vendorId: h.vendorId ?? null,
          dayNumber,
          date: h.checkIn ? new Date(h.checkIn) : null,
        });
      }
      for (const t of day.transportSelections ?? []) {
        pushIfNew({
          bookingId: booking.id,
          supplierType: SupplierType.TRANSPORT,
          supplierName: t.vendorName,
          vendorId: t.vendorId ?? null,
          dayNumber,
        });
      }
      for (const g of day.guideSelections ?? []) {
        pushIfNew({
          bookingId: booking.id,
          supplierType: SupplierType.GUIDE,
          supplierName: g.serviceName,
          vendorId: g.serviceId ?? null,
          dayNumber,
        });
      }
      for (const a of day.airlineSelections ?? []) {
        pushIfNew({
          bookingId: booking.id,
          supplierType: SupplierType.FLIGHT,
          supplierName: `${a.vendorName}${a.flightNumber ? ` (${a.flightNumber})` : ''}`,
          vendorId: a.vendorId ?? null,
          dayNumber,
        });
      }
    }

    // One at a time (not one bulk insert) so every row gets its own createdAt —
    // that timestamp is what keeps the rows in itinerary order.
    for (const r of toCreate) {
      await this.repo.save(this.repo.create(r));
    }
    return this.list(booking.id);
  }

  async create(bookingId: string, dto: CreateSupplierStatusDto): Promise<BookingSupplierStatus> {
    const row = this.repo.create({
      bookingId,
      supplierType: dto.supplierType,
      supplierName: dto.supplierName,
      dayNumber: dto.dayNumber ?? null,
      date: dto.date ? new Date(dto.date) : null,
      notes: dto.notes ?? null,
      status: SupplierBookingStatusValue.PENDING,
    });
    return this.repo.save(row);
  }

  async update(
    bookingId: string,
    id: string,
    dto: UpdateSupplierStatusDto,
    userId?: string,
    /**
     * `enforceVehicleNumbers` is passed by the booking itinerary endpoint. Other callers (e.g. the
     * Department Dashboard) keep their existing behaviour; the booking itself still cannot be
     * confirmed without vehicle numbers (see assertVehicleNumbersForConfirm).
     */
    opts?: { enforceVehicleNumbers?: boolean },
  ): Promise<BookingSupplierStatus> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');

    // A transport line cannot be (or stay) Confirmed while a booked vehicle has no vehicle number.
    // Only checked when this request confirms it or touches the vehicles, so editing notes etc. on an
    // older line is never blocked by this rule.
    const finalStatus = dto.status ?? row.status;
    if (
      opts?.enforceVehicleNumbers &&
      row.supplierType === SupplierType.TRANSPORT &&
      finalStatus === SupplierBookingStatusValue.CONFIRMED &&
      (dto.status === SupplierBookingStatusValue.CONFIRMED || dto.vehicleAssignments !== undefined)
    ) {
      await this.assertRowHasVehicleNumbers(row, dto.vehicleAssignments !== undefined ? dto.vehicleAssignments : row.vehicleAssignments);
    }

    // The same vehicle number may be used more than once on a date, but never by two itineraries at the same time.
    if (row.supplierType === SupplierType.TRANSPORT && dto.vehicleAssignments) {
      await this.assertNoVehicleConflict(row, dto.vehicleAssignments);
    }

    if (dto.supplierName !== undefined) row.supplierName = dto.supplierName;
    if (dto.confirmationNumber !== undefined) row.confirmationNumber = dto.confirmationNumber;
    if (dto.notes !== undefined) row.notes = dto.notes;
    if (dto.ttlDate !== undefined) row.ttlDate = dto.ttlDate ? String(dto.ttlDate).slice(0, 10) : null;
    if (dto.vehicleAssignments !== undefined) {
      row.vehicleAssignments = dto.vehicleAssignments
        ? dto.vehicleAssignments.map((a) => ({
            vehicleNumber: (a.vehicleNumber ?? '').trim(),
            roadCaptainId: a.roadCaptainId ?? null,
            roadCaptainName: a.roadCaptainName ?? null,
            vehicleTypeId: a.vehicleTypeId ?? null,
            vehicleTypeName: a.vehicleTypeName?.trim() || null,
            tourOfficerId: a.tourOfficerId ?? null,
            tourOfficerName: a.tourOfficerName?.trim() || null,
            flightTime: a.flightTime?.trim() || null,
            vendorId: a.vendorId ?? null,
            vendorName: a.vendorName?.trim() || null,
            serviceId: a.serviceId ?? null,
            serviceName: a.serviceName?.trim() || null,
          }))
        : null;
    }
    if (dto.status !== undefined) {
      row.status = dto.status;
      row.confirmedAt = dto.status === SupplierBookingStatusValue.CONFIRMED ? new Date() : row.confirmedAt;
    }
    row.updatedBy = userId ?? row.updatedBy;

    return this.repo.save(row);
  }

  /**
   * A vehicle number may be given to several transport lines on the same date (e.g. a transfer and a sightseeing trip
   * of the same itinerary), but NOT to two different itineraries on the same date at the same time. Two lines belong to
   * different itineraries when they are on different bookings, or on different packages of one multi-itinerary booking.
   * Time = the line's pick-up time (the one set on the Itinerary table, else the transport service's own); a vehicle
   * saved for a pax flight uses that flight time. Lines without any known time count as the same time.
   *
   * Only numbers that are new on this line are checked (`checkAll` re-checks every number, used when the pick-up time
   * changes), so older data that already overlaps never blocks an unrelated edit.
   */
  private async assertNoVehicleConflict(
    row: BookingSupplierStatus,
    assignments: { vehicleNumber?: string | null; flightTime?: string | null }[] | null | undefined,
    checkAll = false,
  ): Promise<void> {
    const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const before = new Set((row.vehicleAssignments ?? []).map((a) => norm(a?.vehicleNumber)).filter(Boolean));
    const mine = (assignments ?? [])
      .map((a) => ({ no: String(a?.vehicleNumber ?? '').trim(), key: norm(a?.vehicleNumber), flightTime: String(a?.flightTime ?? '').trim() }))
      .filter((a) => a.key && (checkAll || !before.has(a.key)));
    if (mine.length === 0 || row.dayNumber == null) return;

    const booking = await this.bookingRepo.findOne({ where: { id: row.bookingId } });
    if (!booking) return;
    const here = await this.transportLineContext(booking, row);
    if (!here.date) return;

    // Other transport lines that could be on this date: every live booking whose trip covers it.
    const candidates = await this.bookingRepo
      .createQueryBuilder('b')
      .where('b.departureDate <= :d', { d: here.date })
      .andWhere('(b.returnDate IS NULL OR b.returnDate >= :d)', { d: here.date })
      .andWhere('b.status != :cancelled', { cancelled: BookingStatus.CANCELLED })
      .getMany();
    if (candidates.length === 0) return;
    const byId = new Map(candidates.map((b) => [b.id, b]));
    const others = await this.repo.find({
      where: { bookingId: In([...byId.keys()]), supplierType: SupplierType.TRANSPORT },
      order: { dayNumber: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });

    // Lines of the same kind of trip only matter when they hold one of the numbers being saved.
    const wanted = new Set(mine.map((m) => m.key));
    const holders = others.filter(
      (o) =>
        o.id !== row.id &&
        o.status !== SupplierBookingStatusValue.CANCELLED &&
        (o.vehicleAssignments ?? []).some((a) => wanted.has(norm(a?.vehicleNumber))),
    );
    if (holders.length === 0) return;

    const contexts = new Map<string, TransportLineContext>();
    for (const o of holders) {
      const b = byId.get(o.bookingId);
      if (b) contexts.set(o.id, await this.transportLineContext(b, o));
    }

    for (const m of mine) {
      const myTime = m.flightTime || here.time;
      for (const o of holders) {
        const there = contexts.get(o.id);
        if (!there || there.date !== here.date) continue;
        // Same itinerary (same booking, same package) = allowed.
        if (o.bookingId === row.bookingId && there.itineraryId === here.itineraryId) continue;
        for (const a of o.vehicleAssignments ?? []) {
          if (norm(a?.vehicleNumber) !== m.key) continue;
          const theirTime = String(a?.flightTime ?? '').trim() || there.time;
          if (theirTime !== myTime) continue;
          const ob = byId.get(o.bookingId)!;
          const where = o.bookingId === row.bookingId ? 'another itinerary of this booking' : `booking ${ob.bookingNumber || ob.id}`;
          throw new ConflictException(
            `Vehicle ${m.no} is already assigned on ${here.date}${myTime ? ` at ${myTime}` : ''} in ${where} (Day ${o.dayNumber}). ` +
              'The same vehicle number cannot be used by two itineraries at the same date and time.',
          );
        }
      }
    }
  }

  /** Date (yyyy-MM-dd), itinerary (package) id and pick-up time ("HH:mm", '' = none) of one transport status line. */
  private async transportLineContext(
    booking: Booking,
    row: BookingSupplierStatus,
  ): Promise<TransportLineContext> {
    const days: any[] = Array.isArray(booking.itinerarySnapshot) ? (booking.itinerarySnapshot as any[]) : [];
    const day = days.find((d, i) => Number(d?.dayNumber ?? i + 1) === row.dayNumber);
    if (!day || row.dayNumber == null) return { date: null, itineraryId: null, time: '' };
    const departure = toIsoDate(booking.departureDate);
    const date = toIsoDate(day?._additionalDate) ?? (departure ? addDaysIso(departure, dayDateOffset(day, row.dayNumber)) : null);
    const itineraryId: string | null = day?.packageItineraryId ?? day?._packageItineraryId ?? null;

    // The Nth transport row of the day pairs with the Nth transport selection of the day.
    const sameDay = (await this.repo.find({
      where: { bookingId: booking.id, supplierType: SupplierType.TRANSPORT, dayNumber: row.dayNumber },
      order: { createdAt: 'ASC', id: 'ASC' },
    })) as BookingSupplierStatus[];
    const idx = sameDay.findIndex((r) => r.id === row.id);
    const selections: any[] = Array.isArray(day?.transportSelections) ? day.transportSelections : [];
    const serviceId = String((idx >= 0 ? selections[idx]?.serviceId : '') ?? '');

    let time = '';
    if (row.pickupTime && (!row.pickupTimeServiceId || row.pickupTimeServiceId === serviceId)) {
      time = row.pickupTime;
    } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(serviceId)) {
      const svc = await this.repo.manager.findOne(Service, { where: { id: serviceId }, select: { id: true, pickupTime: true } }).catch(() => null);
      time = String(svc?.pickupTime ?? '').trim();
    }
    return { date, itineraryId, time };
  }

  /** Throws unless every vehicle booked on this transport selection has a vehicle number or a vendor. */
  private async assertRowHasVehicleNumbers(
    row: BookingSupplierStatus,
    assignments: { vehicleNumber?: string | null; vendorId?: string | null }[] | null | undefined,
  ): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: row.bookingId } });
    const days: any[] = Array.isArray(booking?.itinerarySnapshot) ? (booking!.itinerarySnapshot as any[]) : [];
    const day = days.find((d) => Number(d?.dayNumber) === row.dayNumber);
    const selections: any[] = Array.isArray(day?.transportSelections) ? day.transportSelections : [];

    // Which transport selection of that day this row belongs to (Nth row ↔ Nth selection).
    const sameDay = (await this.list(row.bookingId)).filter(
      (r) => r.supplierType === SupplierType.TRANSPORT && r.dayNumber === row.dayNumber,
    );
    const index = sameDay.findIndex((r) => r.id === row.id);
    const selection = index >= 0 ? selections[index] : undefined;
    // A line that does not come from an itinerary selection has no vehicle slots to fill.
    if (!selection) return;

    // International / Mountain lines can hold more vehicles than the itinerary quantity (one per pax flight time),
    // so every saved slot counts as well.
    const qty = Math.max(vehicleQty(selection._vehicleQty), assignments?.length ?? 0);
    const missing = missingVehicleSlots(qty, assignments);
    if (missing.length) {
      throw new BadRequestException(
        qty > 1
          ? `Select a vehicle number or vendor for vehicle ${missing.join(', ')} of ${qty} before confirming this transport.`
          : 'Select a vehicle number or vendor before confirming this transport.',
      );
    }
  }

  /**
   * Called before a draft / tentative booking is confirmed: every booked vehicle must have a vehicle
   * number. Bookings in any other status are skipped so the normal "already confirmed" error is shown.
   */
  async assertVehicleNumbersForConfirm(bookingId: string): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) return;
    if (![BookingStatus.DRAFT, BookingStatus.TENTATIVE].includes(booking.status)) return;
    const missing = findMissingVehicleNumbers(booking.itinerarySnapshot as any[], await this.list(bookingId));
    if (missing.length) {
      throw new BadRequestException(
        `This booking cannot be confirmed yet — every vehicle needs a vehicle number. ${missing.map(describeMissingVehicle).join('; ')}.`,
      );
    }
  }

  /**
   * The gate in front of every manual way of confirming (which locks) a booking: each accommodation, transport, flight
   * and guide line must be Confirmed (an Issued flight counts). A booking that is already locked is left alone.
   */
  async assertReadyToConfirm(bookingId: string): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) return;
    const open = [BookingStatus.DRAFT, BookingStatus.TENTATIVE, BookingStatus.CANCELLED];
    if (!open.includes(booking.status)) return;
    if (!isReadyToConfirm(booking.itinerarySnapshot as any[], await this.list(bookingId), booking.lineStatuses)) {
      throw new BadRequestException(
        'This booking cannot be confirmed yet — every accommodation, transport, flight and guide line on the Itinerary tab must be Confirmed (or Issued for flights), with its required details filled in.',
      );
    }
  }

  /**
   * True when this booking was taken back from Confirmed by an additional booking (it is Tentative again and has an
   * 'additional' version) AND every itinerary line is now sorted — so it can be confirmed again automatically.
   * Ordinary draft / tentative bookings are never auto-confirmed; they keep the manual Confirm button.
   */
  async shouldAutoConfirmAfterAdditional(bookingId: string): Promise<boolean> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking || booking.status !== BookingStatus.TENTATIVE) return false;
    const additional = await this.revisionRepo.find({ where: { bookingId, scope: 'additional' as any }, select: ['id', 'changes'] });
    // Only an additional booking that took the booking back from Confirmed counts. One made on a booking that was never
    // confirmed (draft / tentative) must not get it confirmed behind Sales' back; older versions have no flag = counted.
    if (!additional.some((r) => (r.changes as any)?.additionalFromConfirmed !== false)) return false;
    return isReadyToConfirm(booking.itinerarySnapshot as any[], await this.list(bookingId), booking.lineStatuses);
  }

  async remove(bookingId: string, id: string): Promise<{ success: true }> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');
    await this.repo.remove(row);
    return { success: true };
  }

  /** Roll-up used by the booking detail header — e.g. "3/5 suppliers confirmed". */
  async summary(bookingId: string): Promise<{ total: number; confirmed: number; pending: number; cancelled: number }> {
    const rows = await this.list(bookingId);
    return {
      total: rows.length,
      confirmed: rows.filter((r) => r.status === SupplierBookingStatusValue.CONFIRMED).length,
      pending: rows.filter((r) => r.status === SupplierBookingStatusValue.PENDING).length,
      cancelled: rows.filter((r) => r.status === SupplierBookingStatusValue.CANCELLED).length,
    };
  }

  /**
   * Stay → View more → "Finalize Booking" (and taking it back). Marks ONE Pre / Post night hotel line of the itinerary as
   * finalized, so the vendor email lists only the finalized pax of that night (see utils/stay-finalize.util.ts).
   *
   * Who may do it: the same people who may change the status of that hotel line (Reservation, the admin tier, or someone
   * holding an open Stay task). It writes only `_stayFinalized` on that hotel line — no price, room, pax, status or date
   * is touched — so it is allowed on a confirmed booking too (Pre / Post nights are added to those).
   */
  async setNightFinalized(
    bookingId: string,
    dto: { dayNumber: number; hotelIndex: number; finalized: boolean },
    user?: { id?: string; roles?: string[] } | null,
  ): Promise<{ dayNumber: number; hotelIndex: number; finalized: boolean; finalizedAt: string | null; finalizedByName: string | null }> {
    const rows = await this.repo.find({
      where: { bookingId, supplierType: SupplierType.HOTEL, dayNumber: dto.dayNumber },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const line = rows[dto.hotelIndex];
    if (!line) throw new BadRequestException('This stay has no supplier line yet — reload the booking and try again');
    await this.assertMayChangeStatus(bookingId, line.id, user);

    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id } }) : null;
    const byName = dbUser ? `${dbUser.firstName ?? ''} ${dbUser.lastName ?? ''}`.trim() || null : null;

    return this.bookingRepo.manager.transaction(async (m) => {
      // Locked, so two people finalizing at the same time cannot overwrite each other's change of the itinerary.
      const booking = await m.findOne(Booking, { where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw new NotFoundException('Booking not found');
      const days: any[] | null = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : null;
      const day = days?.find((d) => Number(d?.dayNumber) === dto.dayNumber);
      if (!days || !day) throw new NotFoundException(`Day ${dto.dayNumber} was not found on this booking`);
      if (day._nightExtension !== 'pre' && day._nightExtension !== 'post') {
        throw new BadRequestException('Only a Pre / Post night can be finalized');
      }
      const hotels: any[] = Array.isArray(day.hotelSelections) ? day.hotelSelections : [];
      const hotel = hotels[dto.hotelIndex];
      if (!hotel) throw new NotFoundException('That stay was not found on this day');
      if (dto.finalized && !nightHasPax(hotel)) {
        throw new BadRequestException('Put at least one pax in a room on this night before finalizing it');
      }

      const updatedHotel = dto.finalized ? withStayFinalized(hotel, { id: user?.id ?? null, name: byName }) : withoutStayFinalized(hotel);
      const nextDays = days.map((d) =>
        d === day ? { ...d, hotelSelections: hotels.map((h, i) => (i === dto.hotelIndex ? updatedHotel : h)) } : d,
      );
      await m.update(Booking, { id: bookingId }, { itinerarySnapshot: nextDays });

      const marker = dto.finalized ? activeStayFinalization(updatedHotel) : null;
      return {
        dayNumber: dto.dayNumber,
        hotelIndex: dto.hotelIndex,
        finalized: !!marker,
        finalizedAt: marker?.at || null,
        finalizedByName: marker?.byName ?? null,
      };
    });
  }
}