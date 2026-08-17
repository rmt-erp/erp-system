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
    const count = await this.repo.count({ where: { bookingId: booking.id, voucherType: type } });
    return `${booking.bookingNumber}-${tag}-${String(count + 1).padStart(2, '0')}`;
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

  private async createHotelVoucher(booking: Booking, day: any, h: any, userId?: string): Promise<BookingVoucher> {
    const checkIn = h.checkIn ?? null;
    const checkOut = h.checkOut ?? null;
    const nights =
      checkIn && checkOut
        ? Math.max(1, Math.round((+new Date(checkOut) - +new Date(checkIn)) / 86400000))
        : null;

    const details: HotelVoucherDetails = {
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

  private async createTransferVoucher(booking: Booking, day: any, t: any, userId?: string): Promise<BookingVoucher> {
    const details: TransferVoucherDetails = {
      vendorName: t.vendorName,
      serviceName: t.serviceName ?? null,
      vehicleTypeName: t.vehicleTypeName ?? null,
      date: this.dateForDay(booking, day.dayNumber),
      dayNumber: day.dayNumber ?? null,
      pax: booking.paxSize ?? null,
      notes: t.notes ?? null,
    };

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