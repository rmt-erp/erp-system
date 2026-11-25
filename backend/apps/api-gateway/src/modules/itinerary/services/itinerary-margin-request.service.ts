import { Injectable, BadRequestException, ForbiddenException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { ItineraryMarginRequest } from '../entities/itinerary-margin-request.entity';
import { CreateItineraryMarginRequestDto, ResolveItineraryMarginRequestDto } from '../dto/itinerary-margin-request.dto';
import { ItineraryService, RequestUser } from './itinerary.service';
import { User, Role, UserRole } from '@app/auth';
import { NotificationService } from '@app/notification';

/** Decided requests stay visible (to the requester and the Super Admin) for this long. */
const RECENT_DECISION_DAYS = 7;
const LIST_LIMIT = 100;

const normalizeRoleName = (role: string) => (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Mirrors the frontend's useIsSuperAdmin: "Super Admin", "super_admin", "super-admin" … — NOT Admin / Administrator. */
const isSuperAdminUser = (user?: RequestUser | null): boolean =>
  !!user?.roles?.some((r) => normalizeRoleName(r) === 'superadmin');

const fmtPct = (n: number) => `${Number(n.toFixed(2))}%`;

/**
 * Margin-change requests for Partner Inbound day items.
 *
 *   Sales user        → POST   itineraries/:id/margin-requests   (create)
 *   Everyone          → GET    itineraries/:id/margin-requests   (state shown in the day item's dropdown)
 *   Everyone          → GET    itinerary-margin-requests          (My Tasks panel — Super Admin: all, others: own)
 *   Super Admin only  → PATCH  itinerary-margin-requests/:id/resolve
 *
 * The margin itself is never written here — the Super Admin sets it on the day
 * item (`_marginPct`), which goes through the normal itinerary save. This
 * service only records the request / decision and sends the notifications.
 */
@Injectable()
export class ItineraryMarginRequestService {
  private readonly logger = new Logger(ItineraryMarginRequestService.name);

  constructor(
    @InjectRepository(ItineraryMarginRequest)
    private readonly repo: Repository<ItineraryMarginRequest>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepo: Repository<UserRole>,
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    private readonly itineraryService: ItineraryService,
    private readonly notificationService: NotificationService,
  ) {}

  private displayName(user?: RequestUser | null): string | null {
    if (!user) return null;
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    return name || user.email || null;
  }

  /** Every active Super Admin (same users -> user_roles -> roles join the comment / lock-request flows use). */
  private async findSuperAdmins(): Promise<User[]> {
    const roles = (await this.roleRepo.find()).filter((r) => normalizeRoleName(r.name) === 'superadmin');
    if (roles.length === 0) return [];
    const userRoles = await this.userRoleRepo.find({ where: { roleId: In(roles.map((r) => r.id)) } });
    const userIds = [...new Set(userRoles.map((ur) => ur.userId))];
    if (userIds.length === 0) return [];
    return this.userRepo.find({ where: { id: In(userIds), isActive: true } });
  }

  private deepLink(r: Pick<ItineraryMarginRequest, 'itineraryId' | 'dayNumber' | 'itemKey' | 'id'>): string {
    return `/itinerary/plan/${r.itineraryId}?day=${r.dayNumber}&item=${encodeURIComponent(r.itemKey)}&marginRequest=${r.id}`;
  }

  /** Finds the saved Partner Inbound selection so the request records the margin that is really on it. */
  private savedMarginOf(days: any[], dayNumber: number, itemKey: string): number | null {
    const day = (days ?? []).find((d: any) => Number(d?.dayNumber) === dayNumber);
    const sel = (day?.activitySupplierSelections ?? []).find(
      (s: any) => s?._isPartnerInbound === true && s?._instanceKey === itemKey,
    );
    if (!sel) return null;
    const own = Number(sel._marginPct);
    if (sel._marginPct != null && Number.isFinite(own) && own >= 0) return own;
    const vendor = Number(sel._vendorMarginPct ?? 0);
    return Number.isFinite(vendor) && vendor > 0 ? vendor : 0;
  }

  // ── Create (Sales) ─────────────────────────────────────────────────────────

  async create(
    itineraryId: string,
    dto: CreateItineraryMarginRequestDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryMarginRequest> {
    if (isSuperAdminUser(currentUser)) {
      throw new BadRequestException('Super Admin can change the margin directly on the day item.');
    }
    // Ownership / access check — same gate every other itinerary write goes through.
    const itinerary = await this.itineraryService.findOne(itineraryId, currentUser);

    const current = this.savedMarginOf(itinerary.days as any[], dto.dayNumber, dto.itemKey) ?? dto.currentMarginPct;
    if (Math.abs(dto.requestedMarginPct - current) < 0.005) {
      throw new BadRequestException('The requested margin is the same as the current margin.');
    }

    // A newer request for the same day item replaces the older pending one.
    await this.repo.update(
      { itineraryId, dayNumber: dto.dayNumber, itemKey: dto.itemKey, status: 'pending' },
      { status: 'cancelled', decidedAt: new Date(), decisionNote: 'Replaced by a newer request' },
    );

    const requestedByName = this.displayName(currentUser) ?? 'A team member';
    const saved = await this.repo.save(
      this.repo.create({
        itineraryId,
        itineraryTitle: itinerary.title ?? null,
        dayNumber: dto.dayNumber,
        itemKey: dto.itemKey,
        vendorId: dto.vendorId ?? null,
        vendorName: dto.vendorName ?? null,
        currentMarginPct: current,
        requestedMarginPct: dto.requestedMarginPct,
        note: dto.note?.trim() || null,
        status: 'pending',
        requestedBy: currentUser?.id ?? null,
        requestedByName,
      }),
    );

    // Bell notification to every Super Admin — best-effort, the request is already saved.
    try {
      const admins = await this.findSuperAdmins();
      const vendor = saved.vendorName ? ` · ${saved.vendorName}` : '';
      await Promise.all(
        admins
          .filter((a) => a.id !== currentUser?.id)
          .map(async (admin) => {
            try {
              await this.notificationService.notifyUser({
                userId: admin.id,
                type: 'itinerary_margin_requested',
                title: `${requestedByName} requested a margin change: ${itinerary.title}`,
                message: `Day ${saved.dayNumber}${vendor} · ${fmtPct(saved.currentMarginPct)} → ${fmtPct(saved.requestedMarginPct)}`,
                link: this.deepLink(saved),
              });
            } catch { /* in-app feed is best-effort */ }
          }),
      );
    } catch (err) {
      this.logger.warn(`margin request ${saved.id}: notify failed: ${(err as Error)?.message}`);
    }

    return saved;
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  /** Requests on one itinerary: every pending one plus recently decided ones. */
  async listForItinerary(itineraryId: string, currentUser?: RequestUser): Promise<ItineraryMarginRequest[]> {
    await this.itineraryService.findOneForView(itineraryId, currentUser);
    const since = new Date(Date.now() - RECENT_DECISION_DAYS * 86_400_000);
    const rows = await this.repo.find({
      where: [
        { itineraryId, status: 'pending' },
        { itineraryId, status: In(['approved', 'declined']), decidedAt: MoreThan(since) },
      ],
      order: { createdAt: 'DESC' },
      take: LIST_LIMIT,
    });
    return rows;
  }

  /**
   * My Tasks panel. Super Admin: every pending request (the ones waiting on them) plus recent decisions.
   * Everyone else: only the requests they made themselves.
   */
  async listInbox(currentUser?: RequestUser): Promise<ItineraryMarginRequest[]> {
    if (!currentUser?.id) return [];
    const since = new Date(Date.now() - RECENT_DECISION_DAYS * 86_400_000);
    const mine = isSuperAdminUser(currentUser) ? {} : { requestedBy: currentUser.id };
    return this.repo.find({
      where: [
        { ...mine, status: 'pending' },
        { ...mine, status: In(['approved', 'declined']), decidedAt: MoreThan(since) },
      ],
      order: { createdAt: 'DESC' },
      take: LIST_LIMIT,
    });
  }

  // ── Resolve (Super Admin) ──────────────────────────────────────────────────

  async resolve(
    id: string,
    dto: ResolveItineraryMarginRequestDto,
    currentUser?: RequestUser,
  ): Promise<ItineraryMarginRequest> {
    if (!isSuperAdminUser(currentUser)) {
      throw new ForbiddenException('Only a Super Admin can decide a margin request.');
    }
    const request = await this.repo.findOne({ where: { id } });
    if (!request) throw new NotFoundException('Margin request not found');
    if (request.status !== 'pending') {
      throw new BadRequestException('This margin request has already been closed.');
    }
    if (dto.decision === 'approved' && dto.appliedMarginPct == null) {
      throw new BadRequestException('appliedMarginPct is required when approving.');
    }

    request.status = dto.decision;
    request.decidedBy = currentUser?.id ?? null;
    request.decidedByName = this.displayName(currentUser);
    request.decidedAt = new Date();
    request.appliedMarginPct = dto.decision === 'approved' ? (dto.appliedMarginPct as number) : null;
    request.decisionNote = dto.note?.trim() || null;
    const saved = await this.repo.save(request);

    // Tell the requester how it went (best-effort).
    if (saved.requestedBy && saved.requestedBy !== currentUser?.id) {
      try {
        const by = saved.decidedByName ?? 'A Super Admin';
        const where = `Day ${saved.dayNumber}${saved.vendorName ? ` · ${saved.vendorName}` : ''}`;
        const approved = saved.status === 'approved';
        await this.notificationService.notifyUser({
          userId: saved.requestedBy,
          type: 'itinerary_margin_decided',
          title: approved
            ? `${by} set the margin to ${fmtPct(saved.appliedMarginPct as number)}: ${saved.itineraryTitle ?? 'itinerary'}`
            : `${by} declined your margin request: ${saved.itineraryTitle ?? 'itinerary'}`,
          message: saved.decisionNote ? `${where} — ${saved.decisionNote}` : where,
          link: `/itinerary/plan/${saved.itineraryId}?day=${saved.dayNumber}&item=${encodeURIComponent(saved.itemKey)}`,
        });
      } catch { /* in-app feed is best-effort */ }
    }
    return saved;
  }
}