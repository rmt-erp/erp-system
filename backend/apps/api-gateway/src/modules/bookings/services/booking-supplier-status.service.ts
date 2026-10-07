import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  BookingSupplierStatus,
  SupplierType,
  SupplierBookingStatusValue,
} from '../entities/booking-supplier-status.entity';
import { Booking } from '../entities/booking.entity';
import { CreateSupplierStatusDto, UpdateSupplierStatusDto } from '../dto/supplier-status.dto';

@Injectable()
export class BookingSupplierStatusService {
  constructor(
    @InjectRepository(BookingSupplierStatus)
    private readonly repo: Repository<BookingSupplierStatus>,
  ) {}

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
  ): Promise<BookingSupplierStatus> {
    const row = await this.repo.findOne({ where: { id, bookingId } });
    if (!row) throw new NotFoundException('Supplier status line not found on this booking');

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
}