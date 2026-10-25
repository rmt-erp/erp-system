import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Role, RolePermission, User, UserRole, hasAdminTierRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Booking } from '../entities/booking.entity';
import type { VendorEmailSection } from '../entities/booking-vendor-email.entity';
import {
  BookingVendorInvoice,
  type VendorInvoiceHistoryEntry,
} from '../entities/booking-vendor-invoice.entity';
import {
  BookingVendorInvoiceChange,
  type VendorInvoiceProposal,
} from '../entities/booking-vendor-invoice-change.entity';
import { DecideInvoiceChangeDto, RequestInvoiceChangeDto, SaveVendorInvoiceDto } from '../dto/booking-vendor-invoice.dto';
import { collectVendorLines } from '../utils/vendor-email-lines.util';
import { changedVendorKeys, lockKey, vendorKeyOf } from '../utils/vendor-invoice-lock.util';
import { todayIso } from '../utils/vendor-final-due.util';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { AutoPostingService, type PostingOutcome } from '../../finance/services/auto-posting.service';
import type { FinanceActor } from '../../finance/finance.types';

export const INVOICE_PERMISSION_RECORD = 'invoices.record';
export const INVOICE_PERMISSION_APPROVE = 'invoices.approve';

const SECTIONS: VendorEmailSection[] = ['stay', 'transport', 'flight', 'suppliers'];
const SECTION_LABEL: Record<VendorEmailSection, string> = {
  stay: 'Stay',
  transport: 'Transport',
  flight: 'Flight',
  suppliers: 'Activity suppliers',
};

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

export interface InvoiceAccess {
  isAdmin: boolean;
  canRecord: boolean;
  canApprove: boolean;
  /** Anyone who may see the Vendor Invoices tab. */
  canView: boolean;
}

export interface VendorInvoiceRow {
  section: VendorEmailSection;
  sectionLabel: string;
  vendorId: string;
  vendorName: string;
  serviceCount: number;
  /** Earliest service date of this vendor on the booking (yyyy-MM-dd). */
  firstServiceDate: string | null;
  invoice: BookingVendorInvoice | null;
  /** True when this vendor's service lines are blocked (invoice approved). */
  locked: boolean;
  /** The open change request on this invoice, if any. */
  pendingChange: BookingVendorInvoiceChange | null;
}

/**
 * Reservation department — vendor invoice verification.
 *
 *   Officer (invoices.record)  records the vendor's invoice number, received date and amount, until approved.
 *   Manager (invoices.approve) approves; the approver and approval date are filled in automatically.
 *   Approved                   → that vendor's service lines on the booking are blocked (assertVendorUnlocked).
 *   Changing an approved one   → a change request that ONLY an Admin can approve:
 *       correct_invoice  applies the new values (invoice stays approved)
 *       unblock_service  sends the invoice back to pending; the Manager approves it again afterwards.
 *   Admin / Super Admin pass every lock and every permission check.
 */
@Injectable()
export class BookingVendorInvoiceService {
  private readonly logger = new Logger(BookingVendorInvoiceService.name);

  constructor(
    @InjectRepository(BookingVendorInvoice) private readonly repo: Repository<BookingVendorInvoice>,
    @InjectRepository(BookingVendorInvoiceChange) private readonly changeRepo: Repository<BookingVendorInvoiceChange>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(UserRole) private readonly userRoleRepo: Repository<UserRole>,
    @InjectRepository(RolePermission) private readonly rolePermissionRepo: Repository<RolePermission>,
    private readonly notificationService: NotificationService,
    private readonly autoPosting: AutoPostingService,
  ) {}

  // ── Access ──────────────────────────────────────────────────────────────

  private async permissionsOf(userId: string): Promise<Set<string>> {
    const roles = await this.userRoleRepo.find({ where: { userId }, select: ['roleId'] });
    if (!roles.length) return new Set();
    const rps = await this.rolePermissionRepo.find({
      where: { roleId: In(roles.map((r) => r.roleId)) },
      relations: ['permission'],
    });
    return new Set(rps.map((rp) => rp.permission?.name).filter((n): n is string => !!n));
  }

  async accessFor(user?: RequestUser | null): Promise<InvoiceAccess> {
    if (!user?.id) return { isAdmin: false, canRecord: false, canApprove: false, canView: false };
    const isAdmin = hasAdminTierRole(user.roles);
    if (isAdmin) return { isAdmin: true, canRecord: true, canApprove: true, canView: true };
    const perms = await this.permissionsOf(user.id);
    const canRecord = perms.has(INVOICE_PERMISSION_RECORD);
    const canApprove = perms.has(INVOICE_PERMISSION_APPROVE);
    return { isAdmin: false, canRecord, canApprove, canView: canRecord || canApprove };
  }

  private async assertView(user?: RequestUser | null): Promise<InvoiceAccess> {
    const a = await this.accessFor(user);
    if (!a.canView) throw new ForbiddenException('You do not have access to vendor invoices');
    return a;
  }

  // ── Reads ───────────────────────────────────────────────────────────────

  /** Every vendor of the booking with its invoice (if recorded), lock state and open change request. */
  async list(booking: Booking, user?: RequestUser | null): Promise<{ access: InvoiceAccess; vendors: VendorInvoiceRow[] }> {
    const access = await this.assertView(user);
    const [invoices, changes] = await Promise.all([
      this.repo.find({ where: { bookingId: booking.id } }),
      this.changeRepo.find({ where: { bookingId: booking.id, status: 'pending' }, order: { requestedAt: 'DESC' } }),
    ]);
    const byKey = new Map(invoices.map((i) => [`${i.section}|${i.vendorKey}`, i]));
    const pendingByInvoice = new Map(changes.map((c) => [c.invoiceId, c]));

    const vendors: VendorInvoiceRow[] = [];
    const seen = new Set<string>();
    for (const section of SECTIONS) {
      const lines = collectVendorLines(booking, section);
      const ids = [...new Set(lines.map((l) => l.vendorId))];
      for (const vendorId of ids) {
        const mine = lines.filter((l) => l.vendorId === vendorId);
        const key = `${section}|${vendorKeyOf(vendorId, mine[0].vendorName)}`;
        seen.add(key);
        const invoice = byKey.get(key) ?? null;
        vendors.push({
          section,
          sectionLabel: SECTION_LABEL[section],
          vendorId,
          vendorName: mine[0].vendorName,
          serviceCount: mine.length,
          firstServiceDate: mine.map((l) => l.date).filter((d): d is string => !!d).sort()[0] ?? null,
          invoice,
          locked: invoice?.status === 'approved',
          pendingChange: invoice ? (pendingByInvoice.get(invoice.id) ?? null) : null,
        });
      }
    }
    // An invoice whose vendor is no longer on the itinerary must stay visible (and its lock stays).
    for (const inv of invoices) {
      if (seen.has(`${inv.section}|${inv.vendorKey}`)) continue;
      vendors.push({
        section: inv.section,
        sectionLabel: SECTION_LABEL[inv.section],
        vendorId: inv.vendorId ?? '',
        vendorName: inv.vendorName,
        serviceCount: 0,
        firstServiceDate: null,
        invoice: inv,
        locked: inv.status === 'approved',
        pendingChange: pendingByInvoice.get(inv.id) ?? null,
      });
    }
    return { access, vendors };
  }

  /** Change requests of one booking, newest first (open and decided). */
  async changeHistory(bookingId: string, user?: RequestUser | null): Promise<BookingVendorInvoiceChange[]> {
    await this.assertView(user);
    return this.changeRepo.find({ where: { bookingId }, order: { requestedAt: 'DESC' }, take: 100 });
  }

  /**
   * Dashboard panels: invoices awaiting the Manager's approval, and open change requests for the
   * Admin. Each part is empty for people who cannot act on it.
   */
  async dashboardQueue(user?: RequestUser | null) {
    const access = await this.accessFor(user);
    const empty = { access, awaitingApproval: [] as any[], changeRequests: [] as any[] };
    if (!access.canView) return empty;

    const [pending, openChanges] = await Promise.all([
      access.canApprove
        ? this.repo.find({ where: { status: 'pending' }, order: { createdAt: 'ASC' }, take: 200 })
        : Promise.resolve([] as BookingVendorInvoice[]),
      access.isAdmin
        ? this.changeRepo.find({ where: { status: 'pending' }, order: { requestedAt: 'ASC' }, take: 200 })
        : Promise.resolve([] as BookingVendorInvoiceChange[]),
    ]);

    const invoiceIds = [...new Set(openChanges.map((c) => c.invoiceId))];
    const changeInvoices = invoiceIds.length ? await this.repo.find({ where: { id: In(invoiceIds) } }) : [];
    const invoiceById = new Map(changeInvoices.map((i) => [i.id, i]));
    const bookingIds = [...new Set([...pending.map((p) => p.bookingId), ...openChanges.map((c) => c.bookingId)])];
    const bookings = bookingIds.length ? await this.bookingRepo.find({ where: { id: In(bookingIds) } }) : [];
    const bookingById = new Map(bookings.map((b) => [b.id, b]));

    return {
      access,
      awaitingApproval: pending.map((p) => ({
        invoiceId: p.id,
        bookingId: p.bookingId,
        bookingNumber: bookingById.get(p.bookingId)?.bookingNumber ?? null,
        section: p.section,
        vendorName: p.vendorName,
        invoiceNumber: p.invoiceNumber,
        receivedDate: p.receivedDate,
        amount: p.amount,
        currency: p.currency,
        recordedByName: p.recordedByName,
      })),
      changeRequests: openChanges.map((c) => {
        const inv = invoiceById.get(c.invoiceId);
        return {
          changeId: c.id,
          invoiceId: c.invoiceId,
          bookingId: c.bookingId,
          bookingNumber: bookingById.get(c.bookingId)?.bookingNumber ?? null,
          kind: c.kind,
          reason: c.reason,
          proposed: c.proposed,
          vendorName: inv?.vendorName ?? null,
          section: inv?.section ?? null,
          requestedByName: c.requestedByName,
          requestedAt: c.requestedAt,
        };
      }),
    };
  }

  // ── Officer: record / edit ──────────────────────────────────────────────

  async save(booking: Booking, dto: SaveVendorInvoiceDto, user?: RequestUser | null): Promise<BookingVendorInvoice> {
    const access = await this.accessFor(user);
    if (!access.canRecord) throw new ForbiddenException('Only a Reservation Officer can record vendor invoices');

    const lines = collectVendorLines(booking, dto.section).filter((l) => l.vendorId === dto.vendorId);
    if (lines.length === 0) throw new BadRequestException('That vendor is not on this booking\'s itinerary for this section');
    if (dto.receivedDate > todayIso()) throw new BadRequestException('The invoice received date cannot be in the future');

    const vendorName = lines[0].vendorName;
    const vendorKey = vendorKeyOf(dto.vendorId, vendorName);
    const existing = await this.repo.findOne({ where: { bookingId: booking.id, section: dto.section, vendorKey } });
    const actorName = fullName(user);
    const at = new Date().toISOString();

    if (existing) {
      if (existing.status === 'approved') {
        throw new ForbiddenException('This invoice is approved and locked. Request a change — an Admin has to approve it.');
      }
      existing.invoiceNumber = dto.invoiceNumber.trim();
      existing.receivedDate = dto.receivedDate;
      existing.amount = dto.amount;
      existing.currency = (dto.currency ?? existing.currency ?? booking.currency ?? 'USD').toUpperCase();
      existing.notes = dto.notes?.trim() || null;
      existing.history = [...(existing.history ?? []), { at, action: 'edited', byId: user?.id ?? null, byName: actorName }];
      return this.repo.save(existing);
    }

    const saved = await this.repo.save(
      this.repo.create({
        bookingId: booking.id,
        section: dto.section,
        vendorKey,
        vendorId: dto.vendorId,
        vendorName,
        invoiceNumber: dto.invoiceNumber.trim(),
        receivedDate: dto.receivedDate,
        amount: dto.amount,
        currency: (dto.currency ?? booking.currency ?? 'USD').toUpperCase(),
        notes: dto.notes?.trim() || null,
        status: 'pending',
        recordedById: user?.id ?? null,
        recordedByName: actorName,
        history: [{ at, action: 'recorded', byId: user?.id ?? null, byName: actorName }],
      }),
    );
    await this.notifyApprovers(booking, saved);
    return saved;
  }

  // ── Manager: approve ────────────────────────────────────────────────────

  async approve(bookingId: string, invoiceId: string, user?: RequestUser | null): Promise<BookingVendorInvoice> {
    const access = await this.accessFor(user);
    if (!access.canApprove) throw new ForbiddenException('Only the Reservation Manager can approve vendor invoices');
    const inv = await this.repo.findOne({ where: { id: invoiceId, bookingId } });
    if (!inv) throw new NotFoundException('Invoice not found on this booking');
    if (inv.status === 'approved') throw new BadRequestException('This invoice is already approved');

    // Approval date is automatic — never taken from the request.
    const now = new Date();
    const name = fullName(user);
    inv.status = 'approved';
    inv.approvedById = user?.id ?? null;
    inv.approvedByName = name;
    inv.approvedAt = now;
    inv.history = [...(inv.history ?? []), { at: now.toISOString(), action: 'approved', byId: user?.id ?? null, byName: name }];
    const saved = await this.repo.save(inv);
    // Post to the ledger (Dr cost, Cr Accounts Payable). Never blocks approval — see AutoPostingService.
    const ledgerPosting = await this.autoPosting.syncVendorInvoice(saved.id, user as FinanceActor | null);

    if (inv.recordedById && inv.recordedById !== user?.id) {
      await this.notify(inv.recordedById, 'booking_invoice_approved', `Invoice approved: ${inv.invoiceNumber}`, `${inv.vendorName} · approved by ${name ?? 'the Reservation Manager'}. The service is now locked.`, `/bookings/${bookingId}?tab=vendor-invoices`);
    }
    return Object.assign(saved, { ledgerPosting }) as BookingVendorInvoice & { ledgerPosting: PostingOutcome };
  }

  // ── Request a change to an approved invoice ─────────────────────────────

  async requestChange(bookingId: string, invoiceId: string, dto: RequestInvoiceChangeDto, user?: RequestUser | null): Promise<BookingVendorInvoiceChange> {
    const access = await this.accessFor(user);
    if (!access.canView) throw new ForbiddenException('You do not have access to vendor invoices');
    const inv = await this.repo.findOne({ where: { id: invoiceId, bookingId } });
    if (!inv) throw new NotFoundException('Invoice not found on this booking');
    if (inv.status !== 'approved') throw new BadRequestException('Only an approved invoice needs a change request — edit it directly');
    const open = await this.changeRepo.findOne({ where: { invoiceId, status: 'pending' } });
    if (open) throw new BadRequestException('There is already an open change request on this invoice');

    let proposed: VendorInvoiceProposal | null = null;
    if (dto.kind === 'correct_invoice') {
      proposed = {};
      if (dto.invoiceNumber !== undefined) proposed.invoiceNumber = dto.invoiceNumber.trim();
      if (dto.receivedDate !== undefined) {
        if (dto.receivedDate > todayIso()) throw new BadRequestException('The invoice received date cannot be in the future');
        proposed.receivedDate = dto.receivedDate;
      }
      if (dto.amount !== undefined) proposed.amount = dto.amount;
      if (Object.keys(proposed).length === 0) throw new BadRequestException('Enter at least one corrected value');
    }

    const name = fullName(user);
    const change = await this.changeRepo.save(
      this.changeRepo.create({
        invoiceId,
        bookingId,
        kind: dto.kind,
        reason: dto.reason.trim(),
        proposed,
        status: 'pending',
        requestedById: user?.id ?? null,
        requestedByName: name,
      }),
    );
    inv.history = [...(inv.history ?? []), { at: new Date().toISOString(), action: 'change_requested', byId: user?.id ?? null, byName: name, note: dto.reason.trim() }];
    await this.repo.save(inv);

    const booking = await this.bookingRepo.findOne({ where: { id: bookingId }, select: ['id', 'bookingNumber'] });
    for (const adminId of await this.adminUserIds()) {
      if (adminId === user?.id) continue;
      await this.notify(
        adminId,
        'booking_invoice_change_requested',
        `Invoice change request: ${booking?.bookingNumber ?? ''}`.trim(),
        `${inv.vendorName} · ${dto.kind === 'unblock_service' ? 'unblock the service' : 'correct the invoice'} · requested by ${name ?? 'Reservation'}`,
        `/bookings/${bookingId}?tab=vendor-invoices`,
      );
    }
    return change;
  }

  // ── Admin: decide a change request ──────────────────────────────────────

  async decideChange(bookingId: string, changeId: string, dto: DecideInvoiceChangeDto, user?: RequestUser | null): Promise<{ change: BookingVendorInvoiceChange; invoice: BookingVendorInvoice }> {
    if (!hasAdminTierRole(user?.roles)) throw new ForbiddenException('Only an Admin can approve or reject changes to an approved invoice');
    const change = await this.changeRepo.findOne({ where: { id: changeId, bookingId } });
    if (!change) throw new NotFoundException('Change request not found on this booking');
    if (change.status !== 'pending') throw new BadRequestException('This change request has already been decided');
    const inv = await this.repo.findOne({ where: { id: change.invoiceId, bookingId } });
    if (!inv) throw new NotFoundException('Invoice not found on this booking');

    const now = new Date();
    const name = fullName(user);
    change.status = dto.decision === 'approve' ? 'approved' : 'rejected';
    change.decidedById = user?.id ?? null;
    change.decidedByName = name;
    change.decidedAt = now;
    change.decisionNote = dto.note?.trim() || null;

    const entry: VendorInvoiceHistoryEntry = {
      at: now.toISOString(),
      action: dto.decision === 'approve' ? 'change_approved' : 'change_rejected',
      byId: user?.id ?? null,
      byName: name,
      note: change.decisionNote,
    };
    inv.history = [...(inv.history ?? []), entry];

    if (dto.decision === 'approve') {
      if (change.kind === 'correct_invoice' && change.proposed) {
        if (change.proposed.invoiceNumber !== undefined) inv.invoiceNumber = change.proposed.invoiceNumber;
        if (change.proposed.receivedDate !== undefined) inv.receivedDate = change.proposed.receivedDate;
        if (change.proposed.amount !== undefined) inv.amount = change.proposed.amount;
        // stays approved
      } else if (change.kind === 'unblock_service') {
        inv.status = 'pending';
        inv.approvedById = null;
        inv.approvedByName = null;
        inv.approvedAt = null;
        inv.history = [...inv.history, { at: now.toISOString(), action: 'reopened', byId: user?.id ?? null, byName: name, note: 'Service unblocked — awaiting the Manager\'s approval again' }];
      }
    }
    const [savedChange, savedInvoice] = await Promise.all([this.changeRepo.save(change), this.repo.save(inv)]);
    // A correction re-posts the corrected amount; reopening the invoice reverses its entry.
    let ledgerPosting: PostingOutcome | null = null;
    if (dto.decision === 'approve') ledgerPosting = await this.autoPosting.syncVendorInvoice(savedInvoice.id, user as FinanceActor | null);

    if (change.requestedById && change.requestedById !== user?.id) {
      await this.notify(
        change.requestedById,
        'booking_invoice_change_decided',
        `Invoice change ${change.status}: ${inv.invoiceNumber}`,
        `${inv.vendorName} · ${change.status} by ${name ?? 'Admin'}${change.decisionNote ? ` — ${change.decisionNote}` : ''}`,
        `/bookings/${bookingId}?tab=vendor-invoices`,
      );
    }
    if (dto.decision === 'approve' && change.kind === 'unblock_service') await this.notifyApprovers(null, savedInvoice, bookingId);
    return { change: savedChange, invoice: Object.assign(savedInvoice, { ledgerPosting }) };
  }

  // ── The lock ────────────────────────────────────────────────────────────

  /** Lock keys (section|vendor) of every approved invoice on the booking — by id and by name. */
  async lockedKeys(bookingId: string): Promise<Set<string>> {
    const rows = await this.repo.find({ where: { bookingId, status: 'approved' }, select: ['id', 'section', 'vendorId', 'vendorName'] });
    const keys = new Set<string>();
    for (const r of rows) {
      keys.add(lockKey(r.section, r.vendorId, r.vendorName));
      keys.add(lockKey(r.section, null, r.vendorName)); // a hand-added line for the same vendor has no id
    }
    return keys;
  }

  async hasApprovedInvoice(bookingId: string): Promise<boolean> {
    return (await this.repo.count({ where: { bookingId, status: 'approved' } })) > 0;
  }

  /** Is this vendor blocked? Admin / Super Admin are never blocked. */
  async isVendorLocked(bookingId: string, section: VendorEmailSection, vendorId: string | null | undefined, vendorName: string | null | undefined, user?: { roles?: string[] } | null): Promise<boolean> {
    if (hasAdminTierRole(user?.roles)) return false;
    const keys = await this.lockedKeys(bookingId);
    return keys.has(lockKey(section, vendorId, vendorName)) || keys.has(lockKey(section, null, vendorName));
  }

  async assertVendorUnlocked(bookingId: string, section: VendorEmailSection, vendorId: string | null | undefined, vendorName: string | null | undefined, user?: { roles?: string[] } | null): Promise<void> {
    if (await this.isVendorLocked(bookingId, section, vendorId, vendorName, user)) {
      throw new ForbiddenException(
        `${vendorName ?? 'This vendor'}'s invoice is approved, so this service is locked. Request a change — an Admin has to approve it.`,
      );
    }
  }

  /** Throws while any vendor invoice on the booking is approved (used for changes that move every service, e.g. the travel dates). */
  async assertNoApprovedInvoice(bookingId: string, user?: { roles?: string[] } | null): Promise<void> {
    if (hasAdminTierRole(user?.roles)) return;
    if (await this.hasApprovedInvoice(bookingId)) {
      throw new ForbiddenException('A vendor invoice on this booking is approved, so the travel dates are locked. Ask an Admin to approve a change on the Vendor Invoices tab.');
    }
  }

  /** Throws when `nextDays` changes the selections of a vendor whose invoice is approved. */
  async assertDaysChangeAllowed(bookingId: string, before: any[] | null | undefined, after: any[] | null | undefined, user?: { roles?: string[] } | null): Promise<void> {
    if (hasAdminTierRole(user?.roles)) return;
    const locked = await this.lockedKeys(bookingId);
    if (locked.size === 0) return;
    const hit = [...changedVendorKeys(before, after)].find((k) => locked.has(k));
    if (hit) {
      throw new ForbiddenException('This amendment changes a service whose vendor invoice is approved and locked. Request a change on the Vendor Invoices tab — an Admin has to approve it.');
    }
  }

  // ── Notifications ───────────────────────────────────────────────────────

  private async notify(userId: string, type: string, title: string, message: string, link: string) {
    await this.notificationService.notifyUser({ userId, type, title, message, link }).catch((e) => this.logger.warn(`Could not notify ${userId}: ${(e as Error).message}`));
  }

  private async adminUserIds(): Promise<string[]> {
    const roles = (await this.roleRepo.find()).filter((r) => hasAdminTierRole([r.name]));
    if (!roles.length) return [];
    const links = await this.userRoleRepo.find({ where: { roleId: In(roles.map((r) => r.id)) }, select: ['userId'] });
    const ids = [...new Set(links.map((l) => l.userId))];
    const users = ids.length ? await this.userRepo.find({ where: { id: In(ids), isActive: true }, select: ['id'] }) : [];
    return users.map((u) => u.id);
  }

  private async approverUserIds(): Promise<string[]> {
    const rps = await this.rolePermissionRepo.find({ where: { permission: { name: INVOICE_PERMISSION_APPROVE } }, relations: ['permission'] });
    const roleIds = [...new Set(rps.map((r) => r.roleId))];
    if (!roleIds.length) return [];
    const links = await this.userRoleRepo.find({ where: { roleId: In(roleIds) }, select: ['userId'] });
    const ids = [...new Set(links.map((l) => l.userId))];
    const users = ids.length ? await this.userRepo.find({ where: { id: In(ids), isActive: true }, select: ['id'] }) : [];
    return users.map((u) => u.id);
  }

  private async notifyApprovers(booking: Booking | null, inv: BookingVendorInvoice, bookingId?: string) {
    const id = booking?.id ?? bookingId ?? inv.bookingId;
    const number = booking?.bookingNumber ?? (await this.bookingRepo.findOne({ where: { id }, select: ['id', 'bookingNumber'] }))?.bookingNumber ?? '';
    for (const uid of await this.approverUserIds()) {
      if (uid === inv.recordedById) continue;
      await this.notify(uid, 'booking_invoice_pending', `Invoice awaiting approval: ${number}`.trim(), `${inv.vendorName} · ${inv.invoiceNumber} · ${inv.currency} ${Number(inv.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, `/bookings/${id}?tab=vendor-invoices`);
    }
  }
}