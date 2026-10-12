import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  BookingVoucher,
  VoucherType,
  VoucherStatus,
  HotelVoucherDetails,
  TransferVoucherDetails,
} from '../entities/booking-voucher.entity';
import { Booking } from '../entities/booking.entity';
import { GenerateVoucherDto } from '../dto/generate-voucher.dto';
import { BookingPdfService } from './booking-pdf.service';

function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * JSON.stringify with sorted keys — Postgres jsonb does not keep key order, so comparing a voucher
 * read back from the database with freshly built details needs an order-independent form.
 */
function stableStringify(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

@Injectable()
export class BookingVoucherService {
  constructor(
    @InjectRepository(BookingVoucher)
    private readonly repo: Repository<BookingVoucher>,
    private readonly pdfService: BookingPdfService,
  ) {}

  async list(bookingId: string): Promise<BookingVoucher[]> {
    return this.repo.find({ where: { bookingId }, order: { createdAt: 'DESC' } });
  }

  private async nextVoucherNumber(booking: Booking, type: VoucherType): Promise<string> {
    const tag = type === VoucherType.HOTEL ? 'HV' : 'TV';
    let n = (await this.repo.count({ where: { bookingId: booking.id, voucherType: type } })) + 1;
    // Rows can be deleted (remove()), so the count alone could repeat a number — step past any taken one.
    for (;;) {
      const candidate = `${booking.bookingNumber}-${tag}-${String(n).padStart(2, '0')}`;
      if ((await this.repo.count({ where: { voucherNumber: candidate } })) === 0) return candidate;
      n += 1;
    }
  }

  /**
   * Auto-creates vouchers straight from the booking's frozen itinerary
   * snapshot — no manual re-entry of hotel/transfer details. Filters in the
   * dto narrow generation to one type/vendor/day; omit them all to
   * (re)generate everything found in the itinerary.
   */
  async generate(booking: Booking, dto: GenerateVoucherDto, userId?: string): Promise<BookingVoucher[]> {
    const days: any[] = booking.itinerarySnapshot ?? [];
    if (!Array.isArray(days) || days.length === 0) {
      throw new BadRequestException('This booking has no itinerary data to generate vouchers from');
    }

    const created: BookingVoucher[] = [];

    for (const day of days) {
      if (dto.dayNumber !== undefined && day.dayNumber !== dto.dayNumber) continue;

      if (!dto.voucherType || dto.voucherType === VoucherType.HOTEL) {
        for (const h of day.hotelSelections ?? []) {
          if (dto.vendorId && h.vendorId !== dto.vendorId) continue;
          created.push(await this.createHotelVoucher(booking, day, h, userId));
        }
      }
      if (!dto.voucherType || dto.voucherType === VoucherType.TRANSFER) {
        for (const t of day.transportSelections ?? []) {
          if (dto.vendorId && t.vendorId !== dto.vendorId) continue;
          created.push(await this.createTransferVoucher(booking, day, t, userId));
        }
      }
    }

    if (created.length === 0) {
      throw new BadRequestException('No matching hotel or transport selections found to voucher');
    }
    return created;
  }

  private occupantsForRoom(booking: Booking, roomTypeName: string): string[] {
    return (booking.paxDetails ?? [])
      .filter((p) => p.roomTypeName === roomTypeName)
      .map((p) => p.paxName || `Pax ${p.label}`);
  }

  private hotelDetails(booking: Booking, h: any): HotelVoucherDetails {
    const checkIn = h.checkIn ?? null;
    const checkOut = h.checkOut ?? null;
    const nights =
      checkIn && checkOut
        ? Math.max(1, Math.round((+new Date(checkOut) - +new Date(checkIn)) / 86400000))
        : null;

    return {
      vendorName: h.vendorName,
      checkIn,
      checkOut,
      nights,
      rooms: (h.rooms ?? []).map((r: any) => ({
        roomTypeName: r.roomTypeName,
        occupants: this.occupantsForRoom(booking, r.roomTypeName),
      })),
      notes: h.notes ?? null,
    };
  }

  private async createHotelVoucher(booking: Booking, day: any, h: any, userId?: string): Promise<BookingVoucher> {
    const details = this.hotelDetails(booking, h);

    const voucherNumber = await this.nextVoucherNumber(booking, VoucherType.HOTEL);
    const voucher = this.repo.create({
      voucherNumber,
      bookingId: booking.id,
      voucherType: VoucherType.HOTEL,
      vendorId: h.vendorId ?? null,
      dayNumber: day.dayNumber ?? null,
      details,
      status: VoucherStatus.GENERATED,
      generatedBy: userId ?? null,
    });
    voucher.pdfHtml = this.buildHotelVoucherHtml(booking, voucherNumber, details);
    return this.repo.save(voucher);
  }

  private transferDetails(booking: Booking, day: any, t: any): TransferVoucherDetails {
    return {
      vendorName: t.vendorName,
      serviceName: t.serviceName ?? null,
      vehicleTypeName: t.vehicleTypeName ?? null,
      date: this.dateForDay(booking, day.dayNumber),
      dayNumber: day.dayNumber ?? null,
      pax: booking.paxSize ?? null,
      notes: t.notes ?? null,
    };
  }

  private async createTransferVoucher(booking: Booking, day: any, t: any, userId?: string): Promise<BookingVoucher> {
    const details = this.transferDetails(booking, day, t);

    const voucherNumber = await this.nextVoucherNumber(booking, VoucherType.TRANSFER);
    const voucher = this.repo.create({
      voucherNumber,
      bookingId: booking.id,
      voucherType: VoucherType.TRANSFER,
      vendorId: t.vendorId ?? null,
      dayNumber: day.dayNumber ?? null,
      details,
      status: VoucherStatus.GENERATED,
      generatedBy: userId ?? null,
    });
    voucher.pdfHtml = this.buildTransferVoucherHtml(booking, voucherNumber, details);
    return this.repo.save(voucher);
  }

  /**
   * Vouchers for ONE vendor of a booking, for the "Final booking" email — safe to call again and
   * again. Hotels ('stay') get hotel vouchers, transport gets transfer vouchers, every other
   * section has no voucher (returns []).
   *
   * For each of the vendor's selections in the itinerary snapshot: an existing live voucher
   * with identical details is REUSED (so sending the final email twice never creates duplicates);
   * otherwise a new voucher is created. Live vouchers of this vendor that no longer match any
   * selection (the itinerary changed) are marked CANCELLED — their numbers are never reused.
   */
  async ensureForVendor(
    booking: Booking,
    vendorId: string,
    section: string,
    userId?: string,
  ): Promise<BookingVoucher[]> {
    const type = section === 'stay' ? VoucherType.HOTEL : section === 'transport' ? VoucherType.TRANSFER : null;
    if (!type) return [];

    const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
    const wanted: { day: any; selection: any; details: HotelVoucherDetails | TransferVoucherDetails }[] = [];
    days.forEach((day, idx) => {
      const dayNumber = day?.dayNumber ?? idx + 1;
      const d = { ...day, dayNumber };
      const picks: any[] = type === VoucherType.HOTEL ? (day?.hotelSelections ?? []) : (day?.transportSelections ?? []);
      for (const selection of picks) {
        if (selection?.vendorId !== vendorId) continue;
        wanted.push({
          day: d,
          selection,
          details:
            type === VoucherType.HOTEL
              ? this.hotelDetails(booking, selection)
              : this.transferDetails(booking, d, selection),
        });
      }
    });
    if (wanted.length === 0) return [];

    const live = (await this.repo.find({ where: { bookingId: booking.id, vendorId, voucherType: type } })).filter(
      (v) => v.status !== VoucherStatus.CANCELLED,
    );
    const unused = new Set(live.map((v) => v.id));
    const result: BookingVoucher[] = [];

    for (const w of wanted) {
      const key = stableStringify(w.details);
      const match = live.find(
        (v) => unused.has(v.id) && (v.dayNumber ?? null) === (w.day.dayNumber ?? null) && stableStringify(v.details) === key,
      );
      if (match) {
        unused.delete(match.id);
        result.push(match);
        continue;
      }
      result.push(
        type === VoucherType.HOTEL
          ? await this.createHotelVoucher(booking, w.day, w.selection, userId)
          : await this.createTransferVoucher(booking, w.day, w.selection, userId),
      );
    }

    // Superseded vouchers: keep the row (audit trail) but mark it cancelled.
    for (const v of live) {
      if (!unused.has(v.id)) continue;
      v.status = VoucherStatus.CANCELLED;
      await this.repo.save(v);
    }
    return result;
  }

  /** Best-effort calendar date for a given itinerary day number, off the booking's departure date. */
  private dateForDay(booking: Booking, dayNumber: number | null | undefined): string | null {
    if (!dayNumber || !booking.departureDate) return null;
    const d = new Date(booking.departureDate);
    d.setDate(d.getDate() + (dayNumber - 1));
    return d.toISOString().slice(0, 10);
  }

  async findOne(bookingId: string, id: string): Promise<BookingVoucher> {
    const voucher = await this.repo.findOne({ where: { id, bookingId } });
    if (!voucher) throw new NotFoundException('Voucher not found on this booking');
    return voucher;
  }

  async markSent(bookingId: string, id: string): Promise<BookingVoucher> {
    const voucher = await this.findOne(bookingId, id);
    voucher.status = VoucherStatus.SENT;
    voucher.sentAt = new Date();
    return this.repo.save(voucher);
  }

  async remove(bookingId: string, id: string): Promise<{ success: true }> {
    const voucher = await this.findOne(bookingId, id);
    await this.repo.remove(voucher);
    return { success: true };
  }

  async getPdfBuffer(bookingId: string, id: string): Promise<Buffer> {
    const voucher = await this.findOne(bookingId, id);
    const html = voucher.pdfHtml ?? '<html><body><p>Voucher content unavailable.</p></body></html>';
    return this.pdfService.renderPdfBuffer(html);
  }

  // ── Simple, self-contained voucher HTML templates ──────────────────────────

  private shell(booking: Booking, voucherNumber: string, kicker: string, bodyHtml: string): string {
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { margin: 32px; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; }
  .kicker { font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; color: #0284c7; font-weight: 700; }
  h1 { font-size: 22px; margin: 4px 0 2px; }
  .sub { color: #64748b; font-size: 12px; margin-bottom: 20px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; }
  td { padding: 8px 0; border-bottom: 1px solid #e2e8f0; font-size: 13px; vertical-align: top; }
  td.label { color: #64748b; width: 160px; }
  td.value { font-weight: 600; }
  .box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin-top: 16px; }
  .footer { margin-top: 28px; font-size: 11px; color: #94a3b8; }
</style></head>
<body>
  <div class="kicker">${kicker}</div>
  <h1>${voucherNumber}</h1>
  <div class="sub">Booking ${booking.bookingNumber} &middot; ${booking.customerName ?? 'Guest'} &middot; ${booking.destination ?? ''}</div>
  ${bodyHtml}
  <div class="footer">Generated automatically from the itinerary on ${fmtDate(new Date())}. Please verify details with the supplier before travel.</div>
</body></html>`;
  }

  private buildHotelVoucherHtml(booking: Booking, voucherNumber: string, d: HotelVoucherDetails): string {
    const roomsRows = d.rooms
      .map(
        (r) => `<tr><td class="label">${r.roomTypeName}</td><td class="value">${r.occupants.length ? r.occupants.join(', ') : '—'}</td></tr>`,
      )
      .join('');
    const body = `
      <div class="box">
        <table>
          <tr><td class="label">Hotel</td><td class="value">${d.vendorName}</td></tr>
          <tr><td class="label">Check-in</td><td class="value">${fmtDate(d.checkIn)}</td></tr>
          <tr><td class="label">Check-out</td><td class="value">${fmtDate(d.checkOut)}</td></tr>
          <tr><td class="label">Nights</td><td class="value">${d.nights ?? '—'}</td></tr>
          ${roomsRows}
          ${d.notes ? `<tr><td class="label">Notes</td><td class="value">${d.notes}</td></tr>` : ''}
        </table>
      </div>`;
    return this.shell(booking, voucherNumber, 'Hotel Voucher', body);
  }

  private buildTransferVoucherHtml(booking: Booking, voucherNumber: string, d: TransferVoucherDetails): string {
    const body = `
      <div class="box">
        <table>
          <tr><td class="label">Transport supplier</td><td class="value">${d.vendorName}</td></tr>
          ${d.serviceName ? `<tr><td class="label">Service</td><td class="value">${d.serviceName}</td></tr>` : ''}
          ${d.vehicleTypeName ? `<tr><td class="label">Vehicle</td><td class="value">${d.vehicleTypeName}</td></tr>` : ''}
          <tr><td class="label">Date</td><td class="value">${fmtDate(d.date)}</td></tr>
          <tr><td class="label">Pax</td><td class="value">${d.pax ?? '—'}</td></tr>
          ${d.notes ? `<tr><td class="label">Notes</td><td class="value">${d.notes}</td></tr>` : ''}
        </table>
      </div>`;
    return this.shell(booking, voucherNumber, 'Transfer Voucher', body);
  }
}