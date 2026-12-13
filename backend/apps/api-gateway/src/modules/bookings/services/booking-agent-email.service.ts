import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Agent } from '../../inventory/entities/inventory.entity';
import { Company } from '@app/settings';
import { BookingsService } from './bookings.service';
import { MailService } from '../../mail/services/mail.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../../mail/utils/shared-sender.util';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { SendBookingAgentEmailDto } from '../dto/send-booking-agent-email.dto';

const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** "YYYY-MM-DD" whether TypeORM handed back a string or a Date. */
const ymd = (d: unknown): string => {
  if (!d) return '—';
  if (typeof d === 'string') return d.slice(0, 10);
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '—';
};

/**
 * "Send Email" column on the Bookings list / Department Dashboard: emails the
 * booking's AGENT the itinerary (the booking's own PDF, same one "Download PDF"
 * produces) together with the price.
 *
 * Unlike BookingsService#sendEmail (itinerary → customer) this does NOT touch the
 * booking: no draft→tentative flip, no pdfSentAt / pdfSentTo update.
 */
@Injectable()
export class BookingAgentEmailService {
  constructor(
    @InjectRepository(Agent) private readonly agentRepository: Repository<Agent>,
    @InjectRepository(Company) private readonly companyRepository: Repository<Company>,
    private readonly bookingsService: BookingsService,
    private readonly mailService: MailService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
    private readonly emailLogService: EmailLogService,
  ) {}

  /** Who the agent is and which address the email will go to by default. */
  async getContact(bookingId: string, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(bookingId, currentUser);
    const agent = booking.agentId
      ? await this.agentRepository.findOne({ where: { id: booking.agentId } })
      : null;
    return {
      agentId: booking.agentId ?? null,
      agentName: agent?.name ?? booking.agentName ?? null,
      contactPerson: agent?.contactPerson ?? null,
      email: agent?.emailId || agent?.invoicingEmailId || null,
    };
  }

  /**
   * Logo for the booking's invoice letterhead: the booking's agent → the agent's "Invoicing Company"
   * (stored on the agent as the company's legal name) → that company's logo.
   * Every field is null when the booking has no agent, the agent has no invoicing company, or the
   * company has no logo — the invoice then keeps showing its default logo.
   */
  async getInvoiceLogo(bookingId: string, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(bookingId, currentUser);
    const agent = booking.agentId
      ? await this.agentRepository.findOne({ where: { id: booking.agentId } })
      : null;
    const invoicingCompany = agent?.invoicingCompany?.trim() || null;

    let company: Company | null = null;
    if (invoicingCompany) {
      const wanted = invoicingCompany.toLowerCase();
      const companies = await this.companyRepository.find();
      company = companies.find((c) => c.legalName?.trim().toLowerCase() === wanted) ?? null;
    }

    return {
      agentId: booking.agentId ?? null,
      invoicingCompany,
      companyName: company?.legalName ?? null,
      logoUrl: company?.logoUrl?.trim() || null,
    };
  }

  async send(bookingId: string, dto: SendBookingAgentEmailDto, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(bookingId, currentUser);
    if (!booking.agentId && !dto.toEmails?.length) {
      throw new BadRequestException('This booking has no agent.');
    }

    const contact = await this.getContact(bookingId, currentUser);
    const to = dto.toEmails?.length ? dto.toEmails : contact.email ? [contact.email] : [];
    if (!to.length) {
      throw new BadRequestException(
        `${contact.agentName ?? 'The agent'} has no email on file — add one under the agent's profile, or enter a recipient.`,
      );
    }

    // Sent AS the office user who clicked "Send" (their connected Gmail) — same rule as the customer email.
    const senderCredential = currentUser?.id
      ? await this.gmailCredentialService.getCredentialForSend(currentUser.id)
      : null;
    // No personal Gmail connected? The email goes out through the shared company mailbox instead, with this
    // user's name and Reply-To (see sharedSenderIdentity) — it is no longer blocked.

    const pdfBuffer = await this.bookingsService.getPdfBuffer(bookingId, currentUser);

    const subject =
      dto.subject?.trim() || `Itinerary & price: ${booking.itineraryTitle ?? booking.destination ?? 'Trip'} (${booking.bookingNumber})`;

    const greeting = `Dear ${contact.contactPerson || contact.agentName || 'Partner'},`;
    const message =
      dto.message?.trim() ||
      `${greeting}\n\nPlease find attached the itinerary and price for ${booking.customerName ?? 'your client'}'s trip.`;

    // paxSize is the booking's total head count and is what every other email / PDF shows; adults + children can lag
    // behind it after an edit, so they are only the fallback.
    const pax = Number(booking.paxSize) || (booking.adultsCount ?? 0) + (booking.childrenCount ?? 0);
    const rows: [string, string][] = [
      ['Booking', booking.bookingNumber],
      ['Itinerary', booking.itineraryTitle ?? '—'],
      ['Destination', booking.destination ?? '—'],
      ['Travel dates', `${ymd(booking.departureDate)} – ${ymd(booking.returnDate)}`],
      ['Travellers', pax ? `${pax} pax` : '—'],
    ];
    if (dto.priceLabel?.trim()) rows.push(['Total price', dto.priceLabel.trim()]);

    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(currentUser?.id, dto.includeSignature);

    const baseHtml = `
      <p>${esc(message).replace(/\n/g, '<br/>')}</p>
      <table style="border-collapse:collapse;font-size:14px;margin:12px 0">
        ${rows
          .map(
            ([k, v]) =>
              `<tr><td style="padding:6px 14px 6px 0;color:#64748b">${esc(k)}</td><td style="padding:6px 0;font-weight:${k === 'Total price' ? 700 : 500};color:#0f172a">${esc(v)}</td></tr>`,
          )
          .join('')}
      </table>
      <p style="color:#64748b;font-size:13px">The full itinerary is attached as a PDF.</p>
    `;
    const html = signature ? signature.appendTo(baseHtml) : baseHtml;

    const attachmentFilename = `${booking.bookingNumber}-itinerary.pdf`;
    const sentByName = [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ') || null;
    const logBase = {
      sourceType: 'booking_agent',
      bookingId: booking.id,
      department: 'agent',
      sourceTitle: `${booking.bookingNumber} · ${contact.agentName ?? 'Agent'} · Itinerary & price`,
      design: 'classic',
      to,
      cc: dto.ccEmails ?? [],
      subject,
      bodyHtml: signature ? signature.forLog(html) : html,
      attachmentFilename,
      attachments: [{ filename: attachmentFilename, content: pdfBuffer, contentType: 'application/pdf' }],
      sentByUserId: currentUser?.id ?? null,
      sentByName,
      recipientType: 'b2b_agent' as const,
      recipientName: contact.agentName ?? null,
      agentId: contact.agentId ?? null,
    };

    try {
      await this.mailService.send({
        to,
        cc: dto.ccEmails,
        subject,
        html,
        attachments: [
          {
            filename: attachmentFilename,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
          ...(signature ? [signature.attachment] : []),
        ],
        senderOverride: senderCredential ?? undefined,
        ...sharedSenderIdentity(currentUser, !!senderCredential),
      });
    } catch (err: any) {
      await this.emailLogService
        .record({ ...logBase, status: EmailLogStatus.FAILED, errorMessage: err?.message ?? 'Failed to send email' })
        .catch(() => null);
      throw err;
    }
    await this.emailLogService.record({ ...logBase, status: EmailLogStatus.SENT }).catch(() => null);

    return { sentTo: to };
  }
}