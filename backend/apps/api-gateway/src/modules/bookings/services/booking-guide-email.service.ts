import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { Department } from '../../departments/entities/department.entity';
import { GuideStaffMember } from '../../inventory/entities/inventory.entity';
import { MailService } from '../../mail/services/mail.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../../mail/utils/shared-sender.util';
import { renderDesignedEmailHtml, DEFAULT_EMAIL_DESIGN_KEY } from '../../mail/utils/email-design.utils';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { departmentHandlesAllVendors, departmentOwnsSection, sectionForDepartment } from '../utils/task-section.util';
import { collectGuideAssignments, type GuideAssignment } from '../utils/guide-email-lines.util';
import { BookingSupplierStatusService } from './booking-supplier-status.service';
import { styleBareTables } from '../booking-vendor-email.templates';
import { buildGuideEmailBody, buildGuideEmailSubject } from '../booking-guide-email.templates';
import { SendBookingGuideEmailDto } from '../dto/booking-guide-email.dto';

/** One e-mail conversation per guide per booking — every email to that guide about this booking goes in the same thread. */
const guideThreadScope = (bookingId: string, guideId: string) => `booking:${bookingId}:guide:${guideId}`;

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

export interface GuideEmailGuideRow {
  guideId: string;
  guideName: string;
  email: string | null;
  phone: string | null;
  roleNames: string[];
  dayNumbers: number[];
  /** yyyy-MM-dd of the first / last day this guide is needed. */
  firstDate: string | null;
  lastDate: string | null;
}

export interface GuideEmailCompose {
  bookingNumber: string;
  guide: { id: string; name: string; email: string | null };
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyHtml: string;
  dayNumbers: number[];
}

@Injectable()
export class BookingGuideEmailService {
  constructor(
    @InjectRepository(GuideStaffMember)
    private readonly guideRepo: Repository<GuideStaffMember>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly supplierStatus: BookingSupplierStatusService,
    private readonly mailService: MailService,
    private readonly emailLogService: EmailLogService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
  ) {}

  /** Same rule as vendor emails: Admin tier, Reservation (Stay owner), Operations or the Guide department. Sales cannot. */
  private async canEmail(user?: RequestUser | null): Promise<boolean> {
    if (hasAdminTierRole(user?.roles)) return true;
    const row = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    const dept: Department | null = row?.department ?? null;
    if (!dept) return false;
    if (sectionForDepartment(dept) === 'stay') return true;
    if (departmentHandlesAllVendors(dept)) return true;
    return departmentOwnsSection(dept, 'guide');
  }

  private async assertMayEmail(user?: RequestUser | null) {
    if (!(await this.canEmail(user))) {
      throw new ForbiddenException('Only the Reservation, Operations or Guide department (or an admin) can email guides');
    }
  }

  private async assignments(booking: Booking): Promise<GuideAssignment[]> {
    const [rows, staff] = await Promise.all([
      this.supplierStatus.list(booking.id),
      this.guideRepo.find(),
    ]);
    return collectGuideAssignments(booking, rows, staff);
  }

  private async assignmentFor(booking: Booking, guideId: string): Promise<GuideAssignment> {
    const found = (await this.assignments(booking)).find((a) => a.staff.id === guideId);
    if (!found) throw new BadRequestException('This guide is not assigned to any day of this booking');
    return found;
  }

  /** The guides picked on this booking's itinerary, each with only the days they are on. */
  async listGuides(booking: Booking, user?: RequestUser | null): Promise<{ canSend: boolean; guides: GuideEmailGuideRow[] }> {
    if (!(await this.canEmail(user))) return { canSend: false, guides: [] };
    const all = await this.assignments(booking);
    return {
      canSend: true,
      guides: all.map((a) => {
        const dates = a.days.map((d) => d.date).filter((d): d is string => !!d).sort();
        return {
          guideId: a.staff.id,
          guideName: a.staff.guideName,
          email: a.staff.email?.trim() || null,
          phone: a.staff.contactNumber?.trim() || null,
          roleNames: [...new Set(a.days.map((d) => d.roleName).filter((r): r is string => !!r))],
          dayNumbers: [...new Set(a.days.map((d) => d.dayNumber))].sort((x, y) => x - y),
          firstDate: dates[0] ?? null,
          lastDate: dates[dates.length - 1] ?? null,
        };
      }),
    };
  }

  async compose(booking: Booking, guideId: string, user?: RequestUser | null): Promise<GuideEmailCompose> {
    await this.assertMayEmail(user);
    const a = await this.assignmentFor(booking, guideId);
    const body = buildGuideEmailBody(booking, a, {
      name: fullName(user) ?? process.env.MAIL_FROM_NAME ?? 'Reservations',
      email: user?.email ?? '',
      companyName: process.env.MAIL_FROM_NAME ?? 'Travel Desk',
    });
    const email = a.staff.email?.trim();
    return {
      bookingNumber: booking.bookingNumber,
      guide: { id: a.staff.id, name: a.staff.guideName, email: email || null },
      to: email ? [email] : [],
      cc: [],
      bcc: [],
      // Later emails to this guide on this booking reply into the first one's thread ("Re: …").
      subject: (await this.mailService.threadSubjectFor(guideThreadScope(booking.id, guideId))) ?? buildGuideEmailSubject(booking),
      bodyHtml: body,
      dayNumbers: [...new Set(a.days.map((d) => d.dayNumber))].sort((x, y) => x - y),
    };
  }

  async send(
    booking: Booking,
    dto: SendBookingGuideEmailDto,
    user?: RequestUser | null,
  ): Promise<{ sentTo: string[] }> {
    await this.assertMayEmail(user);
    const a = await this.assignmentFor(booking, dto.guideId);

    // Sent AS the office user so the guide's reply reaches that person — same rule as vendor emails.
    const credential = user?.id ? await this.gmailCredentialService.getCredentialForSend(user.id) : null;
    // No personal Gmail connected? The email goes out through the shared company mailbox instead, with this
    // user's name and Reply-To (see sharedSenderIdentity) — it is no longer blocked.

    const subject = dto.subject.trim();
    const design = DEFAULT_EMAIL_DESIGN_KEY;
    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(user?.id, dto.includeSignature);
    const styledBody = styleBareTables(dto.bodyHtml);
    const html = renderDesignedEmailHtml({ design, subjectLine: subject, bodyHtml: signature ? signature.appendTo(styledBody) : styledBody });
    const cc = (dto.cc ?? []).map((e) => e.trim()).filter(Boolean);
    const bcc = (dto.bcc ?? []).map((e) => e.trim()).filter(Boolean);
    const sentByName = fullName(user);

    const logBase = {
      sourceType: 'booking_guide',
      bookingId: booking.id,
      department: 'guide',
      sourceTitle: `${booking.bookingNumber} · ${a.staff.guideName} · Guide email`,
      templateId: null,
      templateName: null,
      design,
      to: dto.to,
      cc,
      subject,
      bodyHtml: signature ? signature.forLog(html) : html,
      attachmentFilename: null,
      sentByUserId: user?.id ?? null,
      sentByName,
      recipientType: 'other' as const,
      recipientName: a.staff.guideName,
    };

    try {
      await this.mailService.send({
        to: dto.to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        threadScope: guideThreadScope(booking.id, dto.guideId),
        subject,
        html,
        attachments: signature ? [signature.attachment] : undefined,
        senderOverride: credential ? { ...credential, displayName: sentByName ?? undefined } : undefined,
        ...sharedSenderIdentity(user, !!credential),
      });
    } catch (err: any) {
      await this.emailLogService
        .record({ ...logBase, status: EmailLogStatus.FAILED, errorMessage: err?.message ?? 'Failed to send email' })
        .catch(() => null);
      throw err;
    }
    await this.emailLogService.record({ ...logBase, status: EmailLogStatus.SENT }).catch(() => null);
    return { sentTo: dto.to };
  }
}