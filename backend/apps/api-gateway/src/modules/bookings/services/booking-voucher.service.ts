import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { dayDateOffset } from '../utils/vendor-email-lines.util';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Company } from '@app/settings';
import { User } from '@app/auth';
import {
  BookingVoucher,
  VoucherType,
  VoucherStatus,
  HotelVoucherDetails,
  TransferVoucherDetails,
} from '../entities/booking-voucher.entity';
import { Booking } from '../entities/booking.entity';
import { Vendor } from '../../vendors/entities/vendor.entity';
import { Quotation } from '../../crm/entities/quotation.entity';
import { GenerateVoucherDto } from '../dto/generate-voucher.dto';
import { BookingPdfService } from './booking-pdf.service';
import { pdfTemplateAssetDataUri, resolveImageSrcForRender } from '../../shared/pdf-render.util';

/** Marker written into every voucher built with the "Service Order Voucher" layout. */
const VOUCHER_LAYOUT = 'service-order-v1';

/** 12 Oct 2026 */
function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(+date)) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function esc(s: string | number | null | undefined): string {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || null;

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

/**
 * Compares stored voucher details with freshly built ones, looking ONLY at the keys the stored
 * voucher has. Vouchers issued before the "Service Order Voucher" layout have fewer keys than new
 * ones; comparing just their own keys means an unchanged old voucher is still recognised as
 * unchanged (and reused) instead of being cancelled and re-issued under a new number.
 */
function sameDetails(stored: unknown, fresh: unknown): boolean {
  const a = (stored ?? {}) as Record<string, unknown>;
  const b = (fresh ?? {}) as Record<string, unknown>;
  const pick = (o: Record<string, unknown>) => Object.fromEntries(Object.keys(a).map((k) => [k, o[k] ?? null]));
  return stableStringify(pick(a)) === stableStringify(pick(b));
}

/** Everything about the issuing company / signer that goes on the voucher but is not part of the booking. */
interface VoucherContext {
  company: {
    name: string;
    address: string | null;
    phone: string | null;
    fax: string | null;
    email: string | null;
    tpin: string | null;
    logo: string | null;
  };
  /** "<booking file name or number> / <QT number>" */
  bookingRef: string;
  guestName: string;
  guests: string;
  nationality: string;
  signedBy: string | null;
  vendorAddress: string | null;
}

@Injectable()
export class BookingVoucherService {
  constructor(
    @InjectRepository(BookingVoucher)
    private readonly repo: Repository<BookingVoucher>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(Quotation)
    private readonly quotationRepo: Repository<Quotation>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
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

  /** "AP Package", "MAP Package (3N/4D)" — the meal plan picked for the stay, or null. */
  private mealPlanOf(h: any): string | null {
    const packages: string[] = (h.packageLines ?? [])
      .map((p: any) => (p?.duration ? `${p.name} (${p.duration})` : p?.name))
      .filter(Boolean);
    if (packages.length) return packages.join(', ');
    const meals: string[] = (h.mealLines ?? []).map((m: any) => m?.name).filter(Boolean);
    return meals.length ? meals.join(', ') : null;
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
      mealPlan: this.mealPlanOf(h),
    };
  }

  // ── Context shared by every voucher of a booking ──────────────────────────

  private async companyHeader(): Promise<VoucherContext['company']> {
    const company = await this.companyRepo.find({ order: { createdAt: 'ASC' }, take: 1 }).then((r) => r[0] ?? null);
    const logo =
      resolveImageSrcForRender(company?.logoUrl) ||
      pdfTemplateAssetDataUri(__dirname, 'header-logo-left.png', 'image/png') ||
      null;
    return {
      name: company?.legalName?.trim() || process.env.MAIL_FROM_NAME || 'Travel Desk',
      address: company?.address?.trim() || null,
      phone: company?.phone?.trim() || null,
      // The company settings have no fax field — set VOUCHER_COMPANY_FAX in the environment to print one.
      fax: process.env.VOUCHER_COMPANY_FAX?.trim() || null,
      email: company?.email?.trim() || null,
      tpin: company?.vatPan?.trim() || null,
      logo,
    };
  }

  private async voucherContext(booking: Booking, vendorId: string | null, userId?: string): Promise<VoucherContext> {
    const [company, quotation, vendor, user] = await Promise.all([
      this.companyHeader(),
      booking.quotationId
        ? this.quotationRepo
            .findOne({ where: { id: booking.quotationId }, select: ['id', 'quotationNumber'] })
            .catch(() => null)
        : Promise.resolve(null),
      vendorId ? this.vendorRepo.findOne({ where: { id: vendorId } }).catch(() => null) : Promise.resolve(null),
      userId ? this.userRepo.findOne({ where: { id: userId } }).catch(() => null) : Promise.resolve(null),
    ]);

    const fileRef = booking.bookingFileName?.trim() || booking.bookingNumber;
    const qtRef = quotation?.quotationNumber?.trim() ?? '';
    const pax = booking.paxDetails ?? [];
    const nationalities = [...new Set(pax.map((p) => p?.nationality?.trim()).filter((n): n is string => !!n))];
    const headcount =
      booking.paxSize || (booking.adultsCount ?? 0) + (booking.childrenCount ?? 0) + (booking.infantsCount ?? 0);

    return {
      company,
      bookingRef: [fileRef, qtRef].filter(Boolean).join(' / '),
      guestName: booking.customerName?.trim() || pax.find((p) => p?.paxName?.trim())?.paxName?.trim() || '',
      guests: headcount ? String(headcount) : '',
      nationality: nationalities.join(', '),
      signedBy: fullName(user),
      vendorAddress: [vendor?.address?.trim(), vendor?.city?.trim()].filter(Boolean).join(', ') || null,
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
    voucher.pdfHtml = await this.renderHtml(booking, voucher);
    return this.repo.save(voucher);
  }

  private transferDetails(booking: Booking, day: any, t: any): TransferVoucherDetails {
    return {
      vendorName: t.vendorName,
      serviceName: t.serviceName ?? null,
      vehicleTypeName: t.vehicleTypeName ?? null,
      date: this.dateForDay(booking, day),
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
    voucher.pdfHtml = await this.renderHtml(booking, voucher);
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
   *
   * A reused voucher that was never sent and still carries the old plain layout is re-rendered in
   * place (same number) so the vendor always receives the Service Order Voucher layout.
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
      const match = live.find(
        (v) => unused.has(v.id) && (v.dayNumber ?? null) === (w.day.dayNumber ?? null) && sameDetails(v.details, w.details),
      );
      if (match) {
        unused.delete(match.id);
        if (match.status !== VoucherStatus.SENT && !match.pdfHtml?.includes(VOUCHER_LAYOUT)) {
          match.details = w.details;
          match.pdfHtml = await this.renderHtml(booking, match, userId);
          await this.repo.save(match);
        }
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
  private dateForDay(booking: Booking, day: any): string | null {
    // A post night with a chosen date keeps it, as in the vendor emails and the itinerary tab.
    const chosen = typeof day?._additionalDate === 'string' ? day._additionalDate.slice(0, 10) : '';
    if (day?._nightExtension === 'post' && /^\d{4}-\d{2}-\d{2}$/.test(chosen)) return chosen;
    const dayNumber: number | null | undefined = day?.dayNumber;
    if (!dayNumber || !booking.departureDate) return null;
    const d = new Date(booking.departureDate);
    d.setDate(d.getDate() + dayDateOffset(day, dayNumber));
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

  // ── "Service Order Voucher" HTML ───────────────────────────────────────────

  private async renderHtml(booking: Booking, voucher: BookingVoucher, userId?: string): Promise<string> {
    const ctx = await this.voucherContext(booking, voucher.vendorId ?? null, userId ?? voucher.generatedBy ?? undefined);
    return voucher.voucherType === VoucherType.HOTEL
      ? this.buildHotelVoucherHtml(voucher.voucherNumber, voucher.details as HotelVoucherDetails, ctx)
      : this.buildTransferVoucherHtml(voucher.voucherNumber, voucher.details as TransferVoucherDetails, ctx);
  }

  /** "Deluxe Double (2 rooms, AP Package)" — one line per room type. */
  private roomLines(d: HotelVoucherDetails): string[] {
    const counts = new Map<string, number>();
    for (const r of d.rooms ?? []) {
      const name = r.roomTypeName?.trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].map(([name, qty]) => {
      const inner = [`${qty} room${qty === 1 ? '' : 's'}`, d.mealPlan].filter(Boolean).join(', ');
      return `${name} (${inner})`;
    });
  }

  private shell(
    ctx: VoucherContext,
    voucherNumber: string,
    toLine: string,
    recipientName: string,
    recipientAddress: string | null,
    rows: { left: [string, string]; right: [string, string] | null }[],
    remarks: string | null,
  ): string {
    const c = ctx.company;
    const contact = [
      c.address ? `<div>${esc(c.address)}</div>` : '',
      c.phone ? `<div>Phone: ${esc(c.phone)}</div>` : '',
      c.fax ? `<div>Fax: ${esc(c.fax)}</div>` : '',
      c.email ? `<div>Email: <span class="mail">${esc(c.email)}</span></div>` : '',
    ].join('');

    const bodyRows = rows
      .map(
        (r) => `<tr>
          <td class="l">${esc(r.left[0])}</td><td class="v">${r.left[1]}</td>
          <td class="l">${r.right ? esc(r.right[0]) : ''}</td><td class="v">${r.right ? r.right[1] : ''}</td>
        </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<meta name="voucher-layout" content="${VOUCHER_LAYOUT}" />
<title>${esc(voucherNumber)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Times, 'Liberation Serif', serif; font-size: 12.5px; line-height: 1.35; color: #000; margin: 0; padding: 48px 58px; }
  .logo { height: 58px; margin-bottom: 20px; }
  .logo img { height: 58px; max-width: 220px; object-fit: contain; }
  .company { font-weight: bold; margin-bottom: 8px; }
  .contact div { line-height: 1.3; }
  .mail { color: #0563c1; text-decoration: underline; }
  hr.rule { border: 0; border-top: 1px solid #000; margin: 6px 0 0; }
  .tpin { text-align: right; font-size: 11px; margin-top: 2px; }
  h1.title { text-align: center; font-size: 15.5px; font-weight: bold; text-decoration: underline; margin: 4px 0 24px; letter-spacing: .2px; }
  .to div { line-height: 1.35; }
  p { margin: 0; }
  .gap { height: 16px; }
  table.det { width: 100%; border-collapse: collapse; margin-top: 16px; }
  table.det td { vertical-align: top; padding: 3px 4px 3px 0; }
  td.l { width: 23%; white-space: nowrap; }
  td.v { width: 27%; padding-right: 16px; }
  .note { text-decoration: underline; margin-top: 18px; }
  .sig { width: 105px; border-top: 1px solid #000; margin: 14px 0 6px; }
  .ref { font-size: 9.5px; color: #555; margin-top: 30px; }
</style></head>
<body data-voucher-layout="${VOUCHER_LAYOUT}">
  <div class="logo">${c.logo ? `<img src="${c.logo}" alt="" />` : ''}</div>
  <div class="company">${esc(c.name)}</div>
  <div class="contact">${contact}</div>
  <hr class="rule" />
  <div class="tpin">TPIN no: ${esc(c.tpin ?? '')}</div>

  <h1 class="title">SERVICE ORDER VOUCHER</h1>

  <div class="to">
    <div>To: ${esc(toLine)}</div>
    <div>${esc(recipientName)}</div>
    <div>${esc(recipientAddress ?? '')}</div>
  </div>

  <div class="gap"></div>
  <p>Dear Sir/Madam,</p>
  <div class="gap"></div>
  <p>We would like to request you to provide the following services to our valuable guest.</p>

  <table class="det">
    ${bodyRows}
    <tr><td class="l">Remarks:</td><td class="v" colspan="3">${esc(remarks ?? '')}</td></tr>
  </table>

  <p class="note">Note: Kindly issue the bills as per service order voucher provided with name of the company.</p>

  <div class="gap"></div>
  <p>Thanking you for your kind cooperation.</p>
  <div class="sig"></div>
  <p>Best Regards,</p>
  ${ctx.signedBy ? `<p>${esc(ctx.signedBy)}</p>` : ''}
  <p>${esc(c.name)}</p>

  <div class="ref">Voucher No. ${esc(voucherNumber)}</div>
</body></html>`;
  }

  private buildHotelVoucherHtml(voucherNumber: string, d: HotelVoucherDetails, ctx: VoucherContext): string {
    const rooms = this.roomLines(d);
    const departure = d.checkOut
      ? `${esc(fmtDate(d.checkOut))}${d.nights ? `, ${d.nights} night${d.nights === 1 ? '' : 's'}` : ''}`
      : '';
    return this.shell(
      ctx,
      voucherNumber,
      'Reservation Manager',
      d.vendorName,
      ctx.vendorAddress,
      [
        { left: ['Booking Ref No:', esc(ctx.bookingRef)], right: ['Type of Service:', rooms.map(esc).join('<br/>')] },
        { left: ['Name of the Guest/Group:', esc(ctx.guestName)], right: ['Date of Arrival:', esc(fmtDate(d.checkIn))] },
        { left: ['No of Guests:', esc(ctx.guests)], right: ['Date of Departure:', departure] },
        { left: ['Nationality:', esc(ctx.nationality)], right: null },
      ],
      d.notes ?? null,
    );
  }

  private buildTransferVoucherHtml(voucherNumber: string, d: TransferVoucherDetails, ctx: VoucherContext): string {
    const service = [d.serviceName, d.vehicleTypeName ? `(${d.vehicleTypeName})` : null].filter(Boolean).join(' ');
    return this.shell(
      ctx,
      voucherNumber,
      'Transport Manager',
      d.vendorName,
      ctx.vendorAddress,
      [
        { left: ['Booking Ref No:', esc(ctx.bookingRef)], right: ['Type of Service:', esc(service)] },
        { left: ['Name of the Guest/Group:', esc(ctx.guestName)], right: ['Date of Service:', esc(fmtDate(d.date))] },
        { left: ['No of Guests:', esc(ctx.guests || (d.pax ?? ''))], right: null },
        { left: ['Nationality:', esc(ctx.nationality)], right: null },
      ],
      d.notes ?? null,
    );
  }
}