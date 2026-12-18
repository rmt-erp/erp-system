import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import { Itinerary, ItineraryDay, ItineraryDayActivity } from '../entities/itinerary.entity';
import { ItineraryPdfImage } from '../entities/itinerary-pdf-image.entity';
import { Agent, SalesPerson } from '../../inventory/entities/inventory.entity';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';
import { UpdateItineraryPdfDto } from '../dto/update-itinerary-pdf.dto';
import { AiDayFillDto } from '../dto/ai-day-fill.dto';
import { SendItineraryEmailDto } from '../dto/send-itinerary-email.dto';
import {
  ItineraryPdfService,
  headerLogosFromImages,
  BodyDetailLevel,
  buildCoverDateLine,
  buildDefaultCoverSubtitle,
  buildDefaultCoverTitle,
  buildProposalDateLabel,
} from './itinerary-pdf.service';
import { ItineraryAiService, AiTone, AiRephraseMode, DEFAULT_AI_TONE } from './itinerary-ai.service';
import { MailService } from '../../mail/services/mail.service';
import { EmailTemplateService } from '../../mail/services/email-template.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../../mail/utils/shared-sender.util';
import { pdfSavedVersionsView, withSavedPdfVersion } from '../../shared/pdf-saved-versions';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { renderDesignedEmailHtml, DEFAULT_EMAIL_DESIGN_KEY } from '../../mail/utils/email-design.utils';
import { QuotationsService } from '../../crm/services/quotations.service';
import { CustomersService } from '../../crm/services/customers.service';
import { LeadsService } from '../../crm/services/leads.service';
import { CommunicationsService } from '../../crm/services/communications.service';
import {
  User, Role, UserRole, Permission, RolePermission,
  hasAdminTierRole, isAdminTierRole, ITINERARY_UNLOCK_PERMISSION,
  hasSalesAdminRole, isSalesAdminRole, hasItineraryReviewerRole,
  ITINERARY_DELETE_DAY_PERMISSION,
} from '@app/auth';
import { NotificationService } from '@app/notification';
import { sectionForDepartment } from '../../bookings/utils/task-section.util';
import { buildFrontendUrl } from '@app/common';
import { ItineraryCommentService } from './itinerary-comment.service';
import {
  lockRequestHtml, lockRequestText, lockApprovedHtml, lockApprovedText,
  lockDeclinedHtml, lockDeclinedText,
} from '../itinerary-verification.templates';

// ── Who is E-MAILED about Verify & Lock ───────────────────────────────────────
// The "Verify & Lock requested" e-mail goes only to: Super Admin, Admin /
// Administrator, Sales Admin, and any role that holds itinerary.unlock (see
// ItineraryService#findLockRequestEmailRecipients). Ordinary users — including
// the itinerary's creator and the person who clicked "Request Verify & Lock" —
// are never e-mailed about a request.

// The "approved" / "declined" e-mail that used to go back to whoever requested
// the lock. Off: the requester (a normal user, usually the creator) still gets
// the in-app notification, just no e-mail. Set to true to bring the e-mail back.
const EMAIL_REQUESTER_ON_LOCK_DECISION = false;

// ── Dashboard "Verify & Lock Requests" feed ────────────────────────────────────
// Lightweight projection of an Itinerary for the dashboard widget — see
// ItineraryService#listLockRequests. Deliberately not the full Itinerary
// shape; the widget only ever needs enough to render a row + status badge
// and deep-link into the real itinerary page.
export interface LockRequestSummary {
  id: string;
  title: string;
  destination: string | null;
  numberOfDays: number;
  groupSize: number;
  status: 'pending' | 'approved' | 'declined';
  requestedAt: Date;
  requestedByName: string | null;
  decidedAt: Date | null;
  decidedByName: string | null;
  declineReason: string | null;
}

// ── Ownership scoping ─────────────────────────────────────────────────────────
// Minimal shape of the authenticated user, as attached to the request by
// JwtStrategy (see @app/auth). Passed down from the controller into every
// service method that reads or writes a specific itinerary so access can be
// scoped to "my own records only" (super_admin sees everything).
export interface RequestUser {
  id: string;
  email?: string;
  roles?: string[];
  firstName?: string;
  lastName?: string;
}

@Injectable()
export class ItineraryService {
  constructor(
    @InjectRepository(Itinerary)
    private readonly repo: Repository<Itinerary>,
    @InjectRepository(ItineraryPdfImage)
    private readonly pdfImageRepo: Repository<ItineraryPdfImage>,
    @InjectRepository(Agent)
    private readonly agentRepo: Repository<Agent>,
        @InjectRepository(SalesPerson)
    private readonly salesPersonRepo: Repository<SalesPerson>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepo: Repository<UserRole>,
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepo: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepo: Repository<RolePermission>,
    private readonly pdfService: ItineraryPdfService,
    private readonly aiService: ItineraryAiService,
    private readonly mailService: MailService,
    private readonly emailTemplateService: EmailTemplateService,
    private readonly emailLogService: EmailLogService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
    private readonly quotationsService: QuotationsService,
    private readonly customersService: CustomersService,
    private readonly leadsService: LeadsService,
    private readonly communicationsService: CommunicationsService,
    private readonly commentService: ItineraryCommentService,
    private readonly notificationService: NotificationService,
  ) {}

  // ── Ownership helpers ─────────────────────────────────────────────────────────
  // Admin-tier roles (super_admin, admin, administrator and their spelling
  // variants — see hasAdminTierRole in libs/auth/src/utils/role-access.ts)
  // can see/manage every record; everyone else only their own. This matches
  // — and now shares its role matching with — PermissionsGuard, /auth/profile
  // and the Verify & Lock / Unlock checks below, so a role is never
  // "admin enough" in one layer and not in another.
  //
  // `currentUser.roles` here is the caller's CURRENT roles as resolved by
  // JwtStrategy on every request (not the login-time token snapshot), so
  // assigning someone Admin / Super Admin takes effect immediately.
  private canBypassOwnership(currentUser?: RequestUser | null): boolean {
    if (!currentUser) return true; // internal/system calls with no user context
    // Admin-tier roles, plus Sales Admin — who has to be able to open
    // every itinerary to verify & lock it, not just their own.
    return hasItineraryReviewerRole(currentUser.roles);
  }

  /**
   * Every Agent id whose Inventory record lists the current user as one of
   * its sales reps (Agent.salesPersonIds/salesPersonId — the checkbox list
   * of emails on the Agent's "Sales Persons" field) — i.e. every agent this
   * user is a co-assigned rep for, alongside whoever else is on that
   * account. Matched via email since SalesPerson rows (Inventory setup)
   * and the logged-in User (auth_schema.users) are separate tables with no
   * shared id — SalesPerson.email is expected to match the rep's login
   * email. Returns an empty set (not an error) when the user has no
   * SalesPerson record at all, or none is a co-assigned rep on any agent.
   */
  private async userAssignedAgentIds(currentUser?: RequestUser | null): Promise<Set<string>> {
    if (!currentUser?.email) return new Set();
    // Case/whitespace-insensitive match: the login email (auth_schema.users)
    // and the travel-consultant email (inventory_schema.sales_persons) are
    // entered independently by different people, at different times, so
    // they frequently differ only in case (e.g. "Sales@RoyalMT.com.np" vs
    // "sales@royalmt.com.np") — an exact `=` comparison would silently
    // match nothing in that case.
    const salesPerson = await this.salesPersonRepo
      .createQueryBuilder('sp')
      .where('LOWER(TRIM(sp.email)) = LOWER(TRIM(:email))', { email: currentUser.email })
      .getOne();
    if (!salesPerson) return new Set();
    const agents = await this.agentRepo
      .createQueryBuilder('a')
      .where(':spId = ANY(a.sales_person_ids)', { spId: salesPerson.id })
      .orWhere('a.sales_person_id = CAST(:spId AS uuid)', { spId: salesPerson.id })
      .getMany();
    return new Set(agents.map((a) => a.id));
  }

  /**
   * An itinerary is accessible to: its creator, a super_admin, OR any sales
   * rep who's assigned (alongside the creator) to an agent this itinerary
   * is quoting for (itinerary.selectedAgentIds — the "AGENTS" field on the
   * itinerary sidebar — intersected with userAssignedAgentIds() above).
   * That's what lets every rep on e.g. "Riksja Netherland" view and keep
   * building an itinerary one of their teammates started for that same
   * agent, instead of only the original creator ever being able to open it.
   * Itineraries with no agent selected yet are still creator-only.
   */
  private async assertOwner(itinerary: Itinerary, currentUser?: RequestUser | null): Promise<void> {
    if (this.canBypassOwnership(currentUser)) return;
    if (itinerary.createdBy === currentUser!.id) return;

    const agentIds = itinerary.selectedAgentIds ?? [];
    if (agentIds.length > 0) {
      const myAgentIds = await this.userAssignedAgentIds(currentUser);
      if (agentIds.some((id) => myAgentIds.has(id))) return;
    }

    throw new ForbiddenException('You do not have access to this itinerary');
  }

  // ── Read-only access for the Reservation (Hotel / Accommodation) department ──
  // Reservation works the tasks Sales sends it, so it has to be able to OPEN any itinerary
  // (the Itinerary menu, and the itinerary behind a booking: live totals on the Bookings
  // list, the Cost Breakdown tab, ...) even though it never created them. This is
  // READ-ONLY: every write path still goes through findOne() -> assertOwner(), which does
  // not know about this exception, so Reservation still cannot edit, lock, delete, email
  // or otherwise change someone else's itinerary.
  private async isReservationViewer(currentUser?: RequestUser | null): Promise<boolean> {
    if (!currentUser?.id) return false;
    const row = await this.userRepo.findOne({
      where: { id: currentUser.id },
      relations: ['department'],
    });
    return sectionForDepartment(row?.department) === 'stay';
  }

  /** Admin-tier / Sales Admin, or a Reservation user — may SEE every itinerary (read endpoints only). */
  private async canViewAllItineraries(currentUser?: RequestUser | null): Promise<boolean> {
    // Lists (findAll / stats / statusCounts) are admin-tier + Sales Admin only.
    // Department users (Reservation included) see just what they created, what
    // quotes a shared agent, or what they are assigned to — see
    // scopeListToCreator. Reservation can still OPEN an itinerary by id
    // (findOneForView) so booking detail pages keep working.
    return this.canBypassOwnership(currentUser);
  }

  /**
   * Ids of itineraries the user is ASSIGNED to work on: the itinerary behind any
   * booking task assigned to them (single or multi assignee), or routed to their
   * department as an "Assign Task" section task. Covers the task's own
   * itinerary plus the booking's itinerary / combined packages.
   * Same visibility rule as BookingTaskService#canSeeTask. Best-effort: an error
   * here just means "nothing extra", never a failed list.
   */
  private async assignedItineraryIds(currentUser?: RequestUser | null): Promise<Set<string>> {
    const out = new Set<string>();
    if (!currentUser?.id) return out;
    try {
      const row = await this.userRepo.findOne({
        where: { id: currentUser.id },
        select: ['id', 'departmentId'],
      });
      const departmentId = row?.departmentId ?? null;
      const params: any[] = [currentUser.id, JSON.stringify([{ id: currentUser.id }])];
      let cond = `(CAST(t.assignee_id AS text) = $1 OR t.assignees @> CAST($2 AS jsonb)`;
      if (departmentId) {
        params.push(JSON.stringify([departmentId]));
        cond += ` OR (t.department_ids @> CAST($3 AS jsonb) AND (t.assignee_id IS NULL AND (t.assignees IS NULL OR t.assignees = CAST('[]' AS jsonb))))`;
      }
      cond += `)`;
      const rows: { id: string | null }[] = await this.repo.manager.query(
        `SELECT t.itinerary_id::text AS id
           FROM booking_schema.booking_tasks t
          WHERE ${cond} AND t.itinerary_id IS NOT NULL
         UNION
         SELECT b.itinerary_id::text AS id
           FROM booking_schema.bookings b
           JOIN booking_schema.booking_tasks t ON t.booking_id = b.id
          WHERE ${cond} AND b.itinerary_id IS NOT NULL
         UNION
         SELECT jsonb_array_elements_text(b.itinerary_ids) AS id
           FROM booking_schema.bookings b
           JOIN booking_schema.booking_tasks t ON t.booking_id = b.id
          WHERE ${cond}`,
        params,
      );
      rows.forEach((r) => { if (r.id) out.add(r.id); });
    } catch {
      /* assignment lookup is best-effort */
    }
    return out;
  }

  // ── Verify & Lock / Unlock ────────────────────────────────────────────────────
  // Approval workflow: Sales / the Travel Consultant prepares the itinerary
  // and its costing, then whoever holds the itinerary.unlock permission can
  // review it and "verify & lock" it as the final version. Once locked,
  // it's read-only for everyone except users who hold that same permission.
  //
  // This used to be a hardcoded allowlist of role *names*
  // (super_admin/admin/sales_agent/*_manager), duplicating — and drifting
  // from — the real, DB-backed grant that config/permissions.yml and the
  // Settings → Roles UI actually control. That meant a role that had
  // itinerary.unlock switched on via the Permissions screen (any custom
  // role, or a system role renamed/recreated with a different literal
  // name) would still get rejected here even though the route-level
  // @RequirePermission guard correctly let the request through — the
  // classic "button/notification says yes, action says no" bug. This now
  // resolves the caller's *actual* granted permissions the same way
  // PermissionsGuard does (see libs/auth/src/guards/permissions.guard.ts),
  // so it always agrees with what Settings → Roles shows and with what
  // usePermission('itinerary.unlock') shows on the frontend. super_admin
  // still bypasses everything, matching PermissionsGuard's bypass.
  private async getUserPermissionNames(userId: string): Promise<Set<string>> {
    const userRoles = await this.userRoleRepo.find({ where: { userId } });
    if (!userRoles.length) return new Set();
    const roleIds = [...new Set(userRoles.map((ur) => ur.roleId))];
    const rolePermissions = await this.rolePermissionRepo.find({
      where: roleIds.map((roleId) => ({ roleId })),
      relations: ['permission'],
    });
    return new Set(rolePermissions.map((rp) => rp.permission?.name).filter(Boolean) as string[]);
  }

  /**
   * Can this user Verify & Lock / Unlock / Decline-request on an itinerary?
   *
   *   1. Internal/system calls (no user context) → always.
   *   2. Any admin-tier role (super_admin, admin, administrator, …) → always,
   *      regardless of what is or isn't ticked in Settings → Roles. This is
   *      the same rule PermissionsGuard and /auth/profile apply, so the
   *      button the frontend shows, the route guard and this check all agree.
   *   3. Everyone else → only if one of their roles actually holds the
   *      `itinerary.unlock` permission in the DB (e.g. Sales Manager, or any
   *      custom role someone ticked it for).
   */
  private async canUnlockItinerary(currentUser?: RequestUser | null): Promise<boolean> {
    if (!currentUser) return true; // internal/system calls with no user context
    if (hasAdminTierRole(currentUser.roles)) return true;
    // Sales Admin may always Verify & Lock / Unlock / Decline, regardless of
    // what is ticked for the role in Settings → Roles (mirrors the
    // implied permission in libs/auth/src/utils/role-access.ts).
    if (hasSalesAdminRole(currentUser.roles)) return true;
    const permissions = await this.getUserPermissionNames(currentUser.id);
    return permissions.has(ITINERARY_UNLOCK_PERMISSION);
  }

  /**
   * Can this user delete a single day out of an itinerary's plan?
   * Same shape as canUnlockItinerary: admin-tier roles (super_admin, admin,
   * administrator, …) always can; everyone else only if their role has
   * actually been granted `itinerary.deleteDay` in Settings → Roles.
   */
  private async canDeleteDay(currentUser?: RequestUser | null): Promise<boolean> {
    if (!currentUser) return true; // internal/system calls with no user context
    if (hasAdminTierRole(currentUser.roles)) return true;
    const permissions = await this.getUserPermissionNames(currentUser.id);
    return permissions.has(ITINERARY_DELETE_DAY_PERMISSION);
  }

  /**
   * Public wrapper around canDeleteDay — lets other modules (e.g.
   * BookingsService, when the office deletes a day out of a combined
   * itinerary preview before the booking even exists yet) reuse the exact
   * same "Super Admin / Admin / Administrator, or anyone else explicitly
   * granted itinerary.deleteDay" rule without duplicating it.
   */
  async canUserDeleteDay(currentUser?: RequestUser | null): Promise<boolean> {
    return this.canDeleteDay(currentUser);
  }

  /** Throws if the itinerary is locked and the current user isn't allowed to unlock it. */
  private async assertNotLocked(itinerary: Itinerary, currentUser?: RequestUser | null): Promise<void> {
    if (!itinerary.isLocked) return;
    if (await this.canUnlockItinerary(currentUser)) return;
    throw new ForbiddenException(
      'This itinerary has been verified and locked as the final version, so it can no longer be edited. Ask someone with Verify, Lock & Unlock permission to unlock it first.',
    );
  }

  private displayName(currentUser?: RequestUser | null): string | null {
    if (!currentUser) return null;
    const name = [currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ').trim();
    return name || null;
  }

  /**
   * "Verify & Lock" — called once Sales/the Travel Consultant has prepared
   * the itinerary and its costing. Marks it as the checked, final version.
   * Restricted (in addition to the route-level itinerary.unlock permission
   * check) to the same HOD roles as unlockItinerary, so Sales can never
   * finalize their own itinerary — it must be verified by a Super Admin,
   * Admin or Sales Manager first.
   */
    async lockItinerary(id: string, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    if (itinerary.isLocked) {
      throw new BadRequestException('This itinerary is already locked');
    }
    // NOTE: canUnlockItinerary() is async — it must be awaited before the
    // `!` negation, otherwise `!somePromise` is always `false` (a Promise
    // object is truthy) and this check silently never fires, regardless of
    // the caller's actual permissions.
    if (!(await this.canUnlockItinerary(currentUser))) {
      throw new ForbiddenException(
        'Only an admin, super admin, sales manager or sales/travel consultant can verify and lock an itinerary',
      );
    }
    // Every comment/issue thread (day accordion + costing rows — see
    // ItineraryCommentService) must be resolved before the itinerary can be
    // verified & locked. This is the enforcement half of the "resolve the
    // issue, otherwise no permission to lock" requirement — the reviewer
    // can still see/resolve issues on a not-yet-locked itinerary, but can't
    // finalize it while any are left open.
    const openIssues = await this.commentService.countUnresolved(id);
    if (openIssues > 0) {
      throw new BadRequestException(
        `This itinerary has ${openIssues} unresolved comment${openIssues === 1 ? '' : 's'}. Resolve every issue before verifying & locking.`,
      );
    }
    itinerary.isLocked = true;
    itinerary.lockedAt = new Date();
    itinerary.lockedBy = currentUser?.id ?? null;
    itinerary.lockedByName = this.displayName(currentUser);
    const saved = await this.repo.save(itinerary);

    // If this lock fulfills a pending "Request Verify & Lock", let the
    // original requester know it was approved — same best-effort pattern
    // as requestLock() itself (a notification hiccup shouldn't fail the
    // lock action that already succeeded).
    if (saved.lockRequestedBy) {
      await this.notifyLockDecision(saved, 'approved', currentUser);
    }

    return this.normalizeTourLeaderFields(saved);
  }

  /**
   * Re-opens a verified/locked itinerary for editing. Only the roles that
   * can verify & lock (Super Admin, Admin, Sales Manager / other
   * *_manager roles, and Sales/Travel Consultant) can do this.
   */
  async unlockItinerary(id: string, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    if (!itinerary.isLocked) {
      throw new BadRequestException('This itinerary is not locked');
    }
    // Same missing-await pitfall as lockItinerary() above — must be awaited.
    if (!(await this.canUnlockItinerary(currentUser))) {
      throw new ForbiddenException(
        'Only an admin, super admin, sales manager or sales/travel consultant can unlock a finalized itinerary',
      );
    }
        itinerary.isLocked = false;
    itinerary.unlockedAt = new Date();
    itinerary.unlockedBy = currentUser?.id ?? null;
    itinerary.unlockedByName = this.displayName(currentUser);
    const saved = await this.repo.save(itinerary);
    return this.normalizeTourLeaderFields(saved);
  }

  /**
   * Declines a pending "Request Verify & Lock" instead of locking it — e.g.
   * the reviewer spotted something that needs fixing first. Same audience
   * as lockItinerary (Super Admin/Admin/Sales Manager/Sales-Travel
   * Consultant), but doesn't touch isLocked at all; it just closes out the
   * request and tells the requester why, in-app and by email.
   */
  async declineLockRequest(
    id: string,
    reason: string | undefined,
    currentUser?: RequestUser,
  ): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    // Same missing-await pitfall as lockItinerary()/unlockItinerary() above.
    if (!(await this.canUnlockItinerary(currentUser))) {
      throw new ForbiddenException(
        'Only an admin, super admin, sales manager or sales/travel consultant can decline a Verify & Lock request',
      );
    }
    if (!itinerary.lockRequestedAt || itinerary.lockRequestDeclinedAt) {
      throw new BadRequestException('This itinerary has no pending Verify & Lock request');
    }

    itinerary.lockRequestDeclinedAt = new Date();
    itinerary.lockRequestDeclinedBy = currentUser?.id ?? null;
    itinerary.lockRequestDeclinedByName = this.displayName(currentUser);
    itinerary.lockRequestDeclineReason = reason?.trim() || null;
    const saved = await this.repo.save(itinerary);

    await this.notifyLockDecision(saved, 'declined', currentUser);

    return this.normalizeTourLeaderFields(saved);
  }

  /**
   * Shared notify step for both outcomes of a "Request Verify & Lock" —
   * tells whoever originally requested it (lockRequestedBy/ByName) that a
   * reviewer approved (locked) or declined it. Mirrors requestLock()'s
   * best-effort pattern: in-app and email are independent, and neither
   * failing should surface as an error to the reviewer who just took the
   * action.
   */
  private async notifyLockDecision(
    itinerary: Itinerary,
    decision: 'approved' | 'declined',
    decidedBy?: RequestUser,
  ): Promise<void> {
    if (!itinerary.lockRequestedBy) return;
    const decidedByName = this.displayName(decidedBy) ?? 'A reviewer';
    const itineraryUrl = buildFrontendUrl(`/itinerary/plan/${itinerary.id}`);

    try {
      await this.notificationService.notifyUser({
        userId: itinerary.lockRequestedBy,
        type: decision === 'approved' ? 'itinerary_lock_approved' : 'itinerary_lock_declined',
        title: decision === 'approved'
          ? `${decidedByName} verified & locked: ${itinerary.title}`
          : `${decidedByName} declined Verify & Lock: ${itinerary.title}`,
        message: decision === 'declined' && itinerary.lockRequestDeclineReason
          ? itinerary.lockRequestDeclineReason
          : undefined,
        link: `/itinerary/plan/${itinerary.id}`,
      });
    } catch { /* in-app feed is best-effort */ }

    // In-app notification above is always sent; the e-mail is opt-in (see EMAIL_REQUESTER_ON_LOCK_DECISION).
    if (!EMAIL_REQUESTER_ON_LOCK_DECISION) return;

    const requester = await this.userRepo.findOne({ where: { id: itinerary.lockRequestedBy } });
    if (!requester?.email) return;

    try {
      const params = {
        recipientName: requester.fullName || requester.firstName || 'there',
        decidedByName,
        itineraryTitle: itinerary.title,
        destination: itinerary.destination,
        itineraryUrl,
        reason: itinerary.lockRequestDeclineReason,
      };
      if (decision === 'approved') {
        await this.notificationService.sendEmail(
          requester.email,
          `Verify & Lock approved: ${itinerary.title}`,
          lockApprovedHtml(params),
          lockApprovedText(params),
        );
      } else {
        await this.notificationService.sendEmail(
          requester.email,
          `Verify & Lock declined: ${itinerary.title}`,
          lockDeclinedHtml(params),
          lockDeclinedText(params),
        );
      }
    } catch { /* best-effort */ }
  }

  /**
   * Feed for the dashboard "Verify & Lock Requests" widget. Reviewers
   * (anyone who can unlock — Super Admin/Admin/*_manager) see every
   * itinerary that currently has or has had a request; everyone else only
   * sees the requests they personally made, newest first.
   */
  async listLockRequests(currentUser?: RequestUser, limit = 20): Promise<LockRequestSummary[]> {
    const qb = this.repo.createQueryBuilder('it')
      .where('it.deleted_at IS NULL')
      .andWhere('it.lock_requested_at IS NOT NULL');

    // Same missing-await pitfall as lockItinerary()/unlockItinerary() above.
    if (!(await this.canUnlockItinerary(currentUser))) {
      if (!currentUser?.id) return [];
      qb.andWhere('it.lock_requested_by = :userId', { userId: currentUser.id });
    }

    const rows = await qb
      .orderBy('it.lock_requested_at', 'DESC')
      .take(limit)
      .getMany();

    return rows.map((it) => this.toLockRequestSummary(it));
  }

  private toLockRequestSummary(it: Itinerary): LockRequestSummary {
    let status: LockRequestSummary['status'] = 'pending';
    if (it.isLocked && it.lockedAt && it.lockRequestedAt && it.lockedAt >= it.lockRequestedAt) {
      status = 'approved';
    } else if (
      it.lockRequestDeclinedAt
      && it.lockRequestedAt
      && it.lockRequestDeclinedAt >= it.lockRequestedAt
    ) {
      status = 'declined';
    }
    return {
      id: it.id,
      title: it.title,
      destination: it.destination,
      numberOfDays: it.numberOfDays,
      groupSize: it.groupSize,
      status,
      requestedAt: it.lockRequestedAt as Date,
      requestedByName: it.lockRequestedByName,
      decidedAt: status === 'approved' ? it.lockedAt : status === 'declined' ? it.lockRequestDeclinedAt : null,
      decidedByName: status === 'approved' ? it.lockedByName : status === 'declined' ? it.lockRequestDeclinedByName : null,
      declineReason: status === 'declined' ? it.lockRequestDeclineReason : null,
    };
  }

  /**
   * Every active reviewer — the audience for "Request Verify & Lock"
   * notifications. A "reviewer" is anyone who can actually act on someone
   * else's request: Super Admin, Admin, or any *_manager role (Sales
   * Manager, Operations Manager, Finance Manager, …) — the same set
   * canUnlockItinerary treats as able to verify/lock/decline, MINUS
   * sales_agent. sales_agent is in canUnlockItinerary's set only so a
   * Sales/Travel Consultant can verify & lock their *own* itinerary
   * (they never even see the "Request Verify & Lock" button for that
   * case — see LockControlBtn/usePermission('itinerary.unlock')); they
   * aren't part of the reviewer pool notified about a teammate's request.
   *
   * Previously this only queried the literal `super_admin` role, so an
   * office with only "Admin" users (or Sales/Operations/Finance Managers)
   * never got notified of any Verify & Lock request at all — the request
   * was still recorded (listLockRequests reads it directly from the
   * itinerary row), but nobody was told to go act on it.
   *
   * Joins users -> user_roles -> roles rather than reading
   * currentUser.roles (that's only ever the caller's own JWT claims),
   * since this needs the whole set of people who hold these roles now.
   */
  private async findLockReviewers(): Promise<User[]> {
    const allRoles = await this.roleRepo.find();

    // Roles that hold itinerary.unlock in the DB (Sales Manager, or any
    // custom role someone ticked it for) can act on a request too, even if
    // their name doesn't end in `_manager`.
    const unlockPermission = await this.permissionRepo.findOne({
      where: { name: ITINERARY_UNLOCK_PERMISSION },
    });
    const unlockRoleIds = new Set<string>();
    if (unlockPermission) {
      const grants = await this.rolePermissionRepo.find({
        where: { permissionId: unlockPermission.id },
      });
      for (const g of grants) unlockRoleIds.add(g.roleId);
    }

    const reviewerRoleIds = allRoles
      .filter((r) =>
        isAdminTierRole(r.name)            // super_admin / admin / administrator / …
        || isSalesAdminRole(r.name)        // Sales Admin
        || r.name.endsWith('_manager')     // Sales / Operations / Finance Manager, …
        || unlockRoleIds.has(r.id),        // anyone else granted itinerary.unlock
      )
      .map((r) => r.id);
    if (reviewerRoleIds.length === 0) return [];

    const userRoles = await this.userRoleRepo.find({ where: { roleId: In(reviewerRoleIds) } });
    const userIds = [...new Set(userRoles.map((ur) => ur.userId))];
    if (userIds.length === 0) return [];
    return this.userRepo.find({ where: { id: In(userIds), isActive: true } });
  }

  /**
   * Who gets the "Verify & Lock requested" E-MAIL — every active user whose role is:
   *   • Super Admin, Admin or Administrator (isAdminTierRole),
   *   • Sales Admin (isSalesAdminRole), or
   *   • any role that holds the itinerary.unlock permission in the DB (custom roles).
   * Minus anyone in `excludeUserIds` — the itinerary's creator and the person who
   * made the request are never e-mailed about their own request. Users without an
   * e-mail address are skipped. (`_manager` roles are NOT e-mailed unless they hold
   * itinerary.unlock; the in-app bell still goes to the wider findLockReviewers() pool.)
   */
  private async findLockRequestEmailRecipients(
    excludeUserIds: Array<string | null | undefined>,
  ): Promise<User[]> {
    const allRoles = await this.roleRepo.find();

    const unlockPermission = await this.permissionRepo.findOne({
      where: { name: ITINERARY_UNLOCK_PERMISSION },
    });
    const unlockRoleIds = new Set<string>();
    if (unlockPermission) {
      const grants = await this.rolePermissionRepo.find({
        where: { permissionId: unlockPermission.id },
      });
      for (const g of grants) unlockRoleIds.add(g.roleId);
    }

    const roleIds = allRoles
      .filter((r) =>
        isAdminTierRole(r.name)
        || isSalesAdminRole(r.name)
        || unlockRoleIds.has(r.id),
      )
      .map((r) => r.id);
    if (roleIds.length === 0) return [];

    const excluded = new Set(excludeUserIds.filter((x): x is string => !!x));
    const userRoles = await this.userRoleRepo.find({ where: { roleId: In(roleIds) } });
    const userIds = [...new Set(userRoles.map((ur) => ur.userId))].filter((uid) => !excluded.has(uid));
    if (userIds.length === 0) return [];

    const users = await this.userRepo.find({ where: { id: In(userIds), isActive: true } });
    return users.filter((u) => !!u.email);
  }

  /**
   * "Request Verify & Lock" — the button Sales/the Travel Consultant sees
   * instead of an actionable Lock button (they hold itinerary.edit but not
   * itinerary.unlock, so they have no permission to lock the itinerary
   * themselves). Notifies every reviewer (Super Admin, Admin, and every
   * *_manager role — see findLockReviewers) in-app (bell icon). The E-MAIL
   * goes only to Super Admin, Admin/Administrator, Sales Admin and roles holding
   * itinerary.unlock (see findLockRequestEmailRecipients), never to the
   * itinerary's creator or the requester. A reviewer can then review
   * the itinerary, resolve/confirm any open comment threads, and lock it —
   * see lockItinerary above for the actual gate.
   */
  async requestLock(id: string, currentUser?: RequestUser): Promise<{ requested: true; notifiedCount: number; openIssueCount: number }> {
    const itinerary = await this.findOne(id, currentUser);
    if (itinerary.isLocked) {
      throw new BadRequestException('This itinerary is already verified & locked');
    }

    const openIssueCount = await this.commentService.countUnresolved(id);
    const reviewers = await this.findLockReviewers();
    const requestedByName = this.displayName(currentUser) ?? 'A team member';
    const itineraryUrl = buildFrontendUrl(`/itinerary/plan/${itinerary.id}`);

    // Persist the request itself — this is what the dashboard "Verify &
    // Lock Requests" widget reads (see listLockRequests below); the
    // notifications sent below are a best-effort side channel on top of it,
    // not the source of truth. A fresh request clears any earlier decline
    // so the item goes back to "pending".
    itinerary.lockRequestedAt = new Date();
    itinerary.lockRequestedBy = currentUser?.id ?? null;
    itinerary.lockRequestedByName = requestedByName;
    itinerary.lockRequestDeclinedAt = null;
    itinerary.lockRequestDeclinedBy = null;
    itinerary.lockRequestDeclinedByName = null;
    itinerary.lockRequestDeclineReason = null;
    await this.repo.save(itinerary);

    // In-app bell: unchanged — every reviewer is told. Best-effort per
    // reviewer, so one failure never stops the others or fails the request.
    await Promise.all(reviewers.map(async (admin) => {
      try {
        await this.notificationService.notifyUser({
          userId: admin.id,
          type: 'itinerary_lock_requested',
          title: `${requestedByName} requested Verify & Lock: ${itinerary.title}`,
          message: openIssueCount > 0
            ? `${openIssueCount} unresolved comment${openIssueCount === 1 ? '' : 's'} — review before locking.`
            : `${itinerary.numberOfDays} days · ${itinerary.groupSize} PAX`,
          link: `/itinerary/plan/${itinerary.id}`,
        });
      } catch { /* in-app feed is best-effort */ }
    }));

    // E-mail: Super Admin / Admin / Sales Admin / itinerary.unlock holders only, and
    // never the itinerary's creator or the requester. Lookup is best-effort too — a failure here must not fail the
    // request (it is already saved above).
    let emailRecipients: User[] = [];
    try {
      emailRecipients = await this.findLockRequestEmailRecipients([itinerary.createdBy, currentUser?.id]);
    } catch { /* no e-mails if the lookup fails; the request and bell notifications stand */ }

    await Promise.all(emailRecipients.map(async (recipient) => {
      if (!recipient.email) return;
      try {
        const params = {
          recipientName: recipient.fullName || recipient.firstName,
          requestedByName,
          itineraryTitle: itinerary.title,
          destination: itinerary.destination,
          groupSize: itinerary.groupSize,
          numberOfDays: itinerary.numberOfDays,
          openIssueCount,
          itineraryUrl,
        };
        await this.notificationService.sendEmail(
          recipient.email,
          `Verify & Lock requested: ${itinerary.title}`,
          lockRequestHtml(params),
          lockRequestText(params),
        );
      } catch { /* best-effort — other recipients still get the e-mail */ }
    }));

    return { requested: true, notifiedCount: reviewers.length, openIssueCount };
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────────

  async create(dto: CreateItineraryDto, currentUser?: RequestUser): Promise<Itinerary> {
    const generatedDays = dto.days ?? Array.from({ length: dto.numberOfDays }, (_, i) => ({
      dayNumber: i + 1,
      title: null,
      activities: [],
      notes: null,
      hotelSelections: [],
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
    }));

    const itinerary = this.repo.create({
      ...dto,
      fiscalYearId:      dto.fiscalYearId      ?? null,
      totalDays:         dto.numberOfDays,
      totalNights:       dto.numberOfDays > 0 ? dto.numberOfDays - 1 : 0,
      status:            dto.status            ?? 'draft',
      // USD, not NPR — see the itinerary entity's currency column comment.
      // Nothing on the itinerary builder ever lets the office pick a
      // currency, so this default was silently applied to every itinerary
      // despite everything being quoted in USD.
      currency:          dto.currency          ?? 'USD',
      days:              generatedDays,
      reservations:      dto.reservations      ?? [],
      noteLists:         dto.noteLists         ?? [],
      untitledSections:  dto.untitledSections  ?? [],
      agentOverride:     dto.agentOverride     ?? null,
      // Always trust the authenticated user's id for ownership, never the
      // client-supplied dto.createdBy — that field is easy to spoof and is
      // what "only see itineraries you created" depends on.
      createdBy:         currentUser?.id ?? dto.createdBy ?? null,
    });

    return this.repo.save(itinerary);
  }

  // ── "Build Itinerary from this Quotation" (CRM funnel Phase 1) ────────────
  //
  // Triggered from the quotation detail page. Creates a brand-new Itinerary
  // pre-filled with the quotation's customer/lead link, a best-effort day
  // count derived from validFrom/validTill, pax counts, and the quotation's
  // line items mapped onto day-1 activities (a quotation has no per-day
  // structure of its own, so there's nowhere more specific to place them —
  // the office finishes distributing/pricing them across days in the
  // itinerary editor this hands off to). The itinerary keeps a `quotationId`
  // link so BookingsService#createFromItinerary can later close the loop
  // automatically via QuotationsService#convertToBooking.
  private static readonly ITINERARY_ACTIVITY_TYPES = new Set([
    'custom', 'hotel', 'transport', 'airline', 'guide', 'activity', 'permit',
  ]);

  async createFromQuotation(quotationId: string, currentUser?: RequestUser): Promise<Itinerary> {
    const quotation = await this.quotationsService.findOne(quotationId);

    // Denormalized display name, same convention as Booking.customerName —
    // best-effort only; a lookup failure here shouldn't block the itinerary
    // from being created.
    let customerName: string | null = null;
    if (quotation.customerId) {
      try {
        const customer = await this.customersService.findOne(quotation.customerId);
        customerName = `${customer.firstName} ${customer.lastName}`.trim() || null;
      } catch { /* customer lookup is best-effort */ }
    } else if (quotation.leadId) {
      try {
        const lead = await this.leadsService.findOne(quotation.leadId);
        customerName = `${lead.firstName} ${lead.lastName ?? ''}`.trim() || null;
      } catch { /* lead lookup is best-effort */ }
    }

    const groupSize = Math.max(
      1,
      (quotation.adultsCount ?? 1) + (quotation.childrenCount ?? 0) + (quotation.infantsCount ?? 0),
    );

    // Quotations don't carry travel dates of their own (validFrom/validTill
    // is the quote's *validity* window, not the trip) — using that window's
    // span is the best available signal for an initial day count. The
    // office adjusts this in the itinerary editor once real travel dates
    // are known.
    let numberOfDays = 1;
    if (quotation.validFrom && quotation.validTill) {
      const from = new Date(quotation.validFrom).getTime();
      const till = new Date(quotation.validTill).getTime();
      if (Number.isFinite(from) && Number.isFinite(till) && till > from) {
        numberOfDays = Math.max(1, Math.round((till - from) / (24 * 60 * 60 * 1000)) + 1);
      }
    }

    const items = (quotation.items ?? [])
      .slice()
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

    const day1Activities: ItineraryDayActivity[] = items.map((item, idx) => ({
      id: `qi-${item.id}`,
      time: null,
      title: item.description || `Quotation item ${idx + 1}`,
      description: null,
      type: (ItineraryService.ITINERARY_ACTIVITY_TYPES.has(item.itemType) ? item.itemType : 'custom') as ItineraryDayActivity['type'],
      refId: null,
      refName: null,
      sellingPrice: item.unitPrice != null ? Number(item.unitPrice) : null,
      agentPrice: null,
      currency: quotation.currency,
      durationHours: null,
      notes: `From ${quotation.quotationNumber} — qty ${item.quantity} × ${item.unitPrice} = ${item.totalPrice} ${quotation.currency}`,
    }));

    const days: ItineraryDay[] = Array.from({ length: numberOfDays }, (_, i) => ({
      dayNumber: i + 1,
      title: null,
      activities: i === 0 ? day1Activities : [],
      notes: null,
      hotelSelections: [],
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
    }));

    const itinerary = this.repo.create({
      title: `Itinerary for ${quotation.quotationNumber}`,
      destination: null,
      fiscalYearId: null,
      numberOfDays,
      groupSize,
      hasGitFitPricing: false,
      gitFitType: null,
      hasAgentPricing: false,
      selectedAgentIds: [],
      totalDays: numberOfDays,
      totalNights: numberOfDays > 0 ? numberOfDays - 1 : 0,
      status: 'draft',
      days,
      reservations: [],
      noteLists: [],
      untitledSections: [],
      agentOverride: null,
      currency: quotation.currency,
      leadId: quotation.leadId ?? null,
      customerId: quotation.customerId ?? null,
      quotationId: quotation.id,
      customerName,
      createdBy: currentUser?.id ?? null,
    });

    return this.repo.save(itinerary);
  }

  /**
   * When true (current setting), the Itineraries list ALSO shows itineraries
   * that quote an agent the user is co-assigned to (teammates on the same
   * agent see each other's itineraries). Set to false to show only the
   * itineraries the user created or is assigned to via a booking task.
   */
  private static readonly LIST_INCLUDES_SHARED_AGENT_ITINERARIES = true;

  /**
   * Limits a list query to what the caller may see: itineraries they created,
   * ones quoting an agent they're co-assigned to (when
   * LIST_INCLUDES_SHARED_AGENT_ITINERARIES is on), and ones they are assigned to
   * via a booking task. Used by findAll + statusCounts so the tab badges always
   * match the list.
   */
  private async scopeListToCreator(
    qb: SelectQueryBuilder<Itinerary>,
    currentUser?: RequestUser | null,
  ): Promise<SelectQueryBuilder<Itinerary>> {
    const clauses: string[] = ['it.created_by = :ownerId'];
    const params: Record<string, any> = { ownerId: currentUser!.id };

    if (ItineraryService.LIST_INCLUDES_SHARED_AGENT_ITINERARIES) {
      const myAgentIds = await this.userAssignedAgentIds(currentUser);
      [...myAgentIds].forEach((agentId, i) => {
        const key = `sharedAgent${i}`;
        params[key] = JSON.stringify([agentId]);
        clauses.push(`it.selected_agent_ids @> :${key}`);
      });
    }

    const assignedIds = [...(await this.assignedItineraryIds(currentUser))];
    if (assignedIds.length > 0) {
      params.assignedItineraryIds = assignedIds;
      clauses.push('it.id IN (:...assignedItineraryIds)');
    }

    return qb.andWhere(`(${clauses.join(' OR ')})`, params);
  }

  async findAll(query: ItineraryQueryDto = {}, currentUser?: RequestUser): Promise<Itinerary[]> {
    let qb = this.repo.createQueryBuilder('it')
      .where('it.deleted_at IS NULL');

    // Scope to "my own" unless the caller is a super_admin (or this is an
    // internal call made with no user context at all) — OR unless this is
    // an agentId lookup. Agent 360 (Phase 4) is inherently a cross-rep
    // aggregate: an agent's book of business spans every itinerary anyone
    // on the team has quoted them, so ownership scoping would silently hide
    // most of it. The endpoint is still gated by itinerary.view.
    //
    // "Mine" = itineraries the user created (see scopeListToCreator, which
    // also includes shared-agent and assigned itineraries). Only admin-tier
    // and Sales Admin see everything (canViewAllItineraries).
    if (!(await this.canViewAllItineraries(currentUser)) && !query.agentId) {
      qb = await this.scopeListToCreator(qb, currentUser);
    }

    if (query.fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: query.fiscalYearId });
    }

    if (query.agentId) {
      // selected_agent_ids is jsonb (array of agent ids) — @> is Postgres's
      // jsonb containment operator, true when the left array contains the
      // right one.
      qb = qb.andWhere('it.selected_agent_ids @> :agentIdJson', {
        agentIdJson: JSON.stringify([query.agentId]),
      });
    }

    if (query.status) {
      qb = qb.andWhere('it.status = :status', { status: query.status });
    }

    if (query.search) {
      // Matches the trip itself (title / destination) OR its Travel Consultant
      // (the creating user's name / email) OR any Agent quoted on the trip
      // (selected_agent_ids is a jsonb array of agent ids).
      // created_by is a varchar, so it is compared as text against users.id.
      qb = qb.andWhere(
        `(it.title ILIKE :q
          OR it.destination ILIKE :q
          OR EXISTS (
            SELECT 1 FROM auth_schema.users su
            WHERE su.id::text = it.created_by
              AND (CONCAT_WS(' ', su.first_name, su.last_name) ILIKE :q OR su.email ILIKE :q)
          )
          OR EXISTS (
            SELECT 1 FROM inventory_schema.agents sa
            WHERE sa.deleted_at IS NULL
              AND sa.name ILIKE :q
              AND it.selected_agent_ids @> to_jsonb(sa.id::text)
          ))`,
        { q: `%${query.search}%` },
      );
    }

    if (query.startDate) {
      qb = qb.andWhere('it.start_date >= :sd', { sd: query.startDate });
    }

    if (query.endDate) {
      qb = qb.andWhere('it.end_date <= :ed', { ed: query.endDate });
    }

    if (query.unlinked) {
      qb = qb.andWhere('it.lead_id IS NULL').andWhere('it.customer_id IS NULL');
    }

    if (query.isLocked !== undefined) {
      qb = qb.andWhere('it.is_locked = :isLocked', { isLocked: query.isLocked });
    }

    qb = qb.orderBy('it.created_at', 'DESC');
    if (query.limit) {
      // Paginated: `id` as a tie-breaker keeps the order stable between pages
      // (several rows can share a created_at), so no row is skipped or repeated.
      qb = qb.addOrderBy('it.id', 'DESC').limit(query.limit).offset(query.offset ?? 0);
    }
    const results = await qb.getMany();
    const normalized = results.map((it) => this.normalizeTourLeaderFields(it));
    return this.attachCreatorNames(normalized);
  }

  /**
   * Fills `createdByName` on each itinerary with ONE bulk user lookup.
   * `created_by` is a varchar (not a uuid column), so only values that
   * actually look like user ids are queried — anything else is skipped
   * rather than risking a Postgres uuid-cast error. Read-only, never persisted.
   */
  private async attachCreatorNames(itineraries: Itinerary[]): Promise<Itinerary[]> {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = Array.from(
      new Set(itineraries.map((it) => it.createdBy).filter((id): id is string => !!id && uuidRe.test(id))),
    );
    let nameById = new Map<string, string>();
    if (ids.length) {
      try {
        const users = await this.userRepo.find({ where: { id: In(ids) } });
        nameById = new Map(
          users.map((u) => [
            u.id,
            [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || '',
          ]),
        );
      } catch {
        /* a failed name lookup must never break the itinerary list */
      }
    }
    itineraries.forEach((it) => { it.createdByName = (it.createdBy && nameById.get(it.createdBy)) || null; });
    return itineraries;
  }

  async findOne(id: string, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.repo.findOne({ where: { id } });
    if (!itinerary) throw new NotFoundException(`Itinerary ${id} not found`);
    // Every other method in this service (update, plan, PDF, images, email,
    // AI rephrase…) routes through findOne first, so enforcing ownership
    // here is what protects all of them in one place.
    await this.assertOwner(itinerary, currentUser);
    return this.normalizeTourLeaderFields(itinerary);
  }

  /**
   * READ-ONLY twin of findOne(), used only by GET /itineraries/:id. Same as findOne() except
   * that a Reservation user may open an itinerary they don't own. Never use this from a
   * write path — those must keep calling findOne() so ownership stays enforced.
   */
  async findOneForView(id: string, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.repo.findOne({ where: { id } });
    if (!itinerary) throw new NotFoundException(`Itinerary ${id} not found`);
    try {
      await this.assertOwner(itinerary, currentUser);
    } catch (err) {
      if (err instanceof ForbiddenException) {
        // Read-only exceptions: Reservation (booking detail pages), and anyone
        // assigned to this itinerary through a booking task.
        if (await this.isReservationViewer(currentUser)) {
          return this.normalizeTourLeaderFields(itinerary);
        }
        if ((await this.assignedItineraryIds(currentUser)).has(itinerary.id)) {
          return this.normalizeTourLeaderFields(itinerary);
        }
      }
      throw err;
    }
    return this.normalizeTourLeaderFields(itinerary);
  }

  /** Ensures tourLeaderRooms/tourLeaderCount are never null on the API
   *  response so the frontend never has to special-case missing data
   *  (a stray null here is how "undefined" ends up rendered in the UI). */
  private normalizeTourLeaderFields(itinerary: Itinerary): Itinerary {
    itinerary.tourLeaderRooms = Array.isArray(itinerary.tourLeaderRooms)
      ? itinerary.tourLeaderRooms.filter(
          (r) => r && typeof r.capacity === 'number' && r.capacity > 0 &&
                 typeof r.quantity === 'number' && r.quantity > 0,
        )
      : [];
    itinerary.tourLeaderCount = itinerary.tourLeaderCount ?? 0;
    return itinerary;
  }

  async update(id: string, dto: UpdateItineraryDto, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    await this.assertNotLocked(itinerary, currentUser);

    if (dto.numberOfDays !== undefined && dto.numberOfDays !== itinerary.numberOfDays) {
      const existingDays = itinerary.days ?? [];
      const newCount = dto.numberOfDays;

      if (newCount > existingDays.length) {
        for (let i = existingDays.length + 1; i <= newCount; i++) {
          existingDays.push({
            dayNumber: i,
            title: null,
            activities: [],
            notes: null,
            hotelSelections: [],
            transportSelections: [],
            airlineSelections: [],
            guideSelections: [],
            permitSelections: [],
            activitySelections: [],
          });
        }
      } else {
        existingDays.splice(newCount);
      }

      dto.days        = existingDays;
      dto.totalDays   = newCount;
      dto.totalNights = newCount > 0 ? newCount - 1 : 0;
    }

    Object.assign(itinerary, dto);
    const saved = await this.repo.save(itinerary);
    return this.normalizeTourLeaderFields(saved);
  }

  async savePlan(
    id: string,
    days: any[],
    agentOverride?: any,
    currentUser?: RequestUser,
    syncDayCount = false,
  ): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    await this.assertNotLocked(itinerary, currentUser);
    itinerary.days = days;
    if (agentOverride !== undefined) {
      itinerary.agentOverride = agentOverride;
    }

    // Opt-in (the plan page sets it only when a hotel package such as 2N/3D
    // added days to the plan): make the trip length follow the saved days —
    // numberOfDays/totalDays/totalNights and, when a start date is set, the
    // end date — using the same rule as deleteDay() below. Every other
    // caller of savePlan leaves the header untouched, exactly as before.
    if (syncDayCount && Array.isArray(days) && days.length > 0) {
      const newCount = days.length;
      itinerary.numberOfDays = newCount;
      itinerary.totalDays = newCount;
      itinerary.totalNights = newCount > 0 ? newCount - 1 : 0;
      if (itinerary.startDate) {
        const start = new Date(`${itinerary.startDate}T00:00:00Z`);
        if (!isNaN(start.getTime())) {
          const end = new Date(start.getTime() + Math.max(0, newCount - 1) * 24 * 60 * 60 * 1000);
          itinerary.endDate = end.toISOString().slice(0, 10);
        }
      }
    }
    return this.repo.save(itinerary);
  }

  /**
   * Deletes ONE specific day out of the itinerary's plan (not just the
   * trailing day the numberOfDays +/- stepper trims — see `update()` above)
   * — e.g. removing Day 3 out of 7. Every day after it shifts up to fill
   * the gap (Day 4 becomes Day 3, Day 5 becomes Day 4, …), and
   * numberOfDays/totalDays/totalNights and, if a startDate is set, endDate
   * are all recalculated to match the new, shorter trip length.
   *
   * Restricted to Super Admin / Admin / Administrator (or anyone else
   * explicitly granted `itinerary.deleteDay` — see canDeleteDay above),
   * same as the route-level @RequirePermission('itinerary.deleteDay')
   * guard — kept here too so this can never be bypassed by calling the
   * service directly, and to give a clearer error message than a bare 403.
   */
  async deleteDay(id: string, dayNumber: number, currentUser?: RequestUser): Promise<Itinerary> {
    const itinerary = await this.findOne(id, currentUser);
    await this.assertNotLocked(itinerary, currentUser);

    if (!(await this.canDeleteDay(currentUser))) {
      throw new ForbiddenException(
        'Only a super admin, admin or administrator can delete a day from an itinerary',
      );
    }

    const existingDays = itinerary.days ?? [];
    if (!existingDays.some((d) => d.dayNumber === dayNumber)) {
      throw new NotFoundException(`Day ${dayNumber} not found on this itinerary`);
    }
    if (existingDays.length <= 1) {
      throw new BadRequestException('An itinerary must have at least one day — delete the itinerary itself instead');
    }

    // Remove the day and renumber everything after it down by one, exactly
    // like handleDayReorder's renumbering on the frontend, so dayNumber
    // stays a dense 1..N sequence with no gaps.
    const remaining = existingDays
      .filter((d) => d.dayNumber !== dayNumber)
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((d, i) => ({ ...d, dayNumber: i + 1 }));

    const newCount = remaining.length;
    itinerary.days = remaining;
    itinerary.numberOfDays = newCount;
    itinerary.totalDays = newCount;
    itinerary.totalNights = newCount > 0 ? newCount - 1 : 0;

    // Keep the trip's end date consistent with its new (shorter) length,
    // same "startDate + (numberOfDays - 1) days" rule the frontend booking
    // pages already use to resolve a day's calendar date (see
    // BookingDayAccordion#dateForDay) — only when a start date is actually
    // set; itineraries without travel dates yet are left alone.
    if (itinerary.startDate) {
      const start = new Date(`${itinerary.startDate}T00:00:00Z`);
      if (!isNaN(start.getTime())) {
        const end = new Date(start.getTime() + Math.max(0, newCount - 1) * 24 * 60 * 60 * 1000);
        itinerary.endDate = end.toISOString().slice(0, 10);
      }
    }

    const saved = await this.repo.save(itinerary);
    return this.normalizeTourLeaderFields(saved);
  }

  async remove(id: string, currentUser?: RequestUser): Promise<void> {
    const itinerary = await this.findOne(id, currentUser);
    await this.assertNotLocked(itinerary, currentUser);
    await this.repo.softRemove(itinerary);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────────

  async stats(fiscalYearId?: string, currentUser?: RequestUser): Promise<{ status: string; count: number }[]> {
    let qb = this.repo
      .createQueryBuilder('it')
      .select('it.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('it.deleted_at IS NULL');

    if (!(await this.canViewAllItineraries(currentUser))) {
      qb = qb.andWhere('it.created_by = :ownerId', { ownerId: currentUser!.id });
    }

    if (fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: fiscalYearId });
    }

    const rows = await qb.groupBy('it.status').getRawMany();
    return rows.map(r => ({ status: r.status, count: Number(r.count) }));
  }

  /**
   * Per-status totals for the "All itineraries" page (tab badges + header count).
   * Scoped EXACTLY like findAll() — via scopeListToCreator, so the tab badges
   * always match the list.
   * Ignores search/status on purpose: the badges always show the whole picture.
   */
  async statusCounts(
    fiscalYearId?: string,
    currentUser?: RequestUser,
  ): Promise<{ total: number; draft: number; confirmed: number; cancelled: number }> {
    let qb = this.repo
      .createQueryBuilder('it')
      .select('it.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('it.deleted_at IS NULL');

    if (!(await this.canViewAllItineraries(currentUser))) {
      qb = await this.scopeListToCreator(qb, currentUser);
    }

    if (fiscalYearId) {
      qb = qb.andWhere('it.fiscal_year_id = :fyId', { fyId: fiscalYearId });
    }

    const rows = await qb.groupBy('it.status').getRawMany();
    const out = { total: 0, draft: 0, confirmed: 0, cancelled: 0 };
    for (const r of rows) {
      const n = Number(r.count) || 0;
      out.total += n;
      if (r.status === 'draft' || r.status === 'confirmed' || r.status === 'cancelled') out[r.status as 'draft' | 'confirmed' | 'cancelled'] = n;
    }
    return out;
  }

  // ── Import: copy records from another fiscal year ─────────────────────────────

  /**
   * Copies all itineraries from `sourceFiscalYearId` into `targetFiscalYearId`.
   * Each copy gets a fresh id, new timestamps, status reset to 'draft',
   * and its fiscalYearId set to the target.
   */
  async importFromFiscalYear(
    sourceFiscalYearId: string,
    targetFiscalYearId: string,
    currentUser?: RequestUser,
  ): Promise<{ imported: number }> {
    const sources = await this.repo.find({
      where: this.canBypassOwnership(currentUser)
        ? { fiscalYearId: sourceFiscalYearId }
        : { fiscalYearId: sourceFiscalYearId, createdBy: currentUser!.id },
      withDeleted: false,
    });

    if (sources.length === 0) return { imported: 0 };

    const copies = sources.map(src => this.repo.create({
      fiscalYearId:     targetFiscalYearId,
      title:            src.title,
      destination:      src.destination,
      numberOfDays:     src.numberOfDays,
      groupSize:        src.groupSize,
      hasGitFitPricing: src.hasGitFitPricing,
      gitFitType:       src.gitFitType,
      hasAgentPricing:  src.hasAgentPricing,
      hasMarkup:        src.hasMarkup,
      markupPercent:    src.markupPercent,
      startDate:        src.startDate,
      endDate:          src.endDate,
      totalDays:        src.totalDays,
      totalNights:      src.totalNights,
      status:           'draft',
      days:             src.days,
      reservations:     src.reservations,
      noteLists:        src.noteLists,
      untitledSections: src.untitledSections,
      agentOverride:    src.agentOverride,
      currency:         src.currency,
      notes:            src.notes,
      createdBy:        src.createdBy,
    }));

    await this.repo.save(copies);
    return { imported: copies.length };
  }

  // ── Merge itineraries ──────────────────────────────────────────────────────
  //
  // Lets the office combine any two (or more) itineraries they can view —
  // their own, or ones shared via a co-assigned agent (see assertOwner) —
  // into one brand-new itinerary. The merge is non-destructive: every
  // source itinerary is left exactly as it was, and the result is a fresh
  // record (its own id, `createdBy` = whoever ran the merge, `mergedFrom`
  // pointing back at the sources) rather than a mutation of any of them.
  // That sidesteps needing edit access on every source — view access
  // (already enforced by findOne/assertOwner below) is all a merge needs.
  //
  // Merge rules, source-by-source in the order the caller listed
  // `itineraryIds`:
  //   - days: concatenated in that order, dayNumber renumbered 1..N so the
  //     merged plan reads as one continuous trip. Every id nested inside a
  //     day (activities, images) is re-prefixed per source so two sources
  //     can never collide on an id in the merged record.
  //   - reservations / noteLists / untitledSections: concatenated the same
  //     way (ids re-prefixed for the latter two, for the same reason).
  //   - numberOfDays/totalDays/totalNights: recomputed from the merged day
  //     count, not summed from the sources' own (possibly stale) fields.
  //   - groupSize: the largest of the sources' group sizes — the merged
  //     plan needs to accommodate whichever leg has the most pax.
  //   - hasGitFitPricing / hasAgentPricing / hasTourLeader / hasMarkup:
  //     true if ANY source has it on; the specific settings (gitFitType,
  //     markupPercent, …) are taken from the first source that has the
  //     flag on.
  //   - selectedAgentIds: union across all sources.
  //   - tourLeaderRooms: concatenated across sources that have a tour
  //     leader; tourLeaderCount summed across them.
  //   - startDate/endDate: earliest start / latest end across sources that
  //     have dates set; null if none do.
  //   - status is always reset to 'draft', and isLocked/agentOverride/
  //     lead-customer-quotation links are NOT carried over — a merged
  //     itinerary is a new draft, not a continuation of any one source's
  //     CRM trail or lock state (each source might disagree on all of
  //     these, so starting fresh avoids silently picking one arbitrarily).
  //   - currency: taken from the first source; if the sources disagree on
  //     currency, a note is appended flagging it so the office notices and
  //     can reconcile pricing manually rather than the numbers silently
  //     being treated as one currency.
  async mergeItineraries(
    itineraryIds: string[],
    title: string | undefined,
    destination: string | undefined,
    currentUser?: RequestUser,
  ): Promise<Itinerary> {
    // findOne() enforces `itinerary.view` access per record (see
    // assertOwner) and throws NotFoundException/ForbiddenException for any
    // id the caller can't reach — so a merge attempt naming an itinerary
    // the user doesn't have access to fails outright rather than silently
    // dropping it. Array order is preserved by Promise.all regardless of
    // which lookup resolves first.
    const sources = await Promise.all(itineraryIds.map((id) => this.findOne(id, currentUser)));

    const days: ItineraryDay[] = [];
    const reservations: any[] = [];
    const noteLists: any[] = [];
    const untitledSections: any[] = [];
    const tourLeaderRooms: any[] = [];
    const selectedAgentIdSet = new Set<string>();
    let dayCursor = 0;

    sources.forEach((src, idx) => {
      const prefix = `m${idx}`;

      for (const day of src.days ?? []) {
        dayCursor += 1;
        days.push({
          ...JSON.parse(JSON.stringify(day)),
          dayNumber: dayCursor,
          activities: (day.activities ?? []).map((a) => ({ ...a, id: `${prefix}-${a.id}` })),
          images: (day.images ?? []).map((img) => ({ ...img, id: `${prefix}-${img.id}` })),
        });
      }

      for (const r of src.reservations ?? []) reservations.push(JSON.parse(JSON.stringify(r)));

      for (const nl of src.noteLists ?? []) {
        noteLists.push({
          ...nl,
          id: `${prefix}-${nl.id}`,
          items: (nl.items ?? []).map((it: any) => ({ ...it, id: `${prefix}-${it.id}` })),
        });
      }

      for (const us of src.untitledSections ?? []) {
        untitledSections.push({
          ...us,
          id: `${prefix}-${us.id}`,
          lists: (us.lists ?? []).map((nl: any) => ({
            ...nl,
            id: `${prefix}-${nl.id}`,
            items: (nl.items ?? []).map((it: any) => ({ ...it, id: `${prefix}-${it.id}` })),
          })),
        });
      }

      if (src.hasTourLeader) tourLeaderRooms.push(...(src.tourLeaderRooms ?? []));
      for (const agentId of src.selectedAgentIds ?? []) selectedAgentIdSet.add(agentId);
    });

    const numberOfDays = days.length || 1;
    const hasGitFitPricing = sources.some((s) => s.hasGitFitPricing);
    const hasAgentPricing = sources.some((s) => s.hasAgentPricing);
    const hasTourLeader = sources.some((s) => s.hasTourLeader);
    const hasMarkup = sources.some((s) => s.hasMarkup);

    const startDates = sources.map((s) => s.startDate).filter((d): d is string => !!d).sort();
    const endDates = sources.map((s) => s.endDate).filter((d): d is string => !!d).sort();

    const distinctCurrencies = Array.from(new Set(sources.map((s) => s.currency).filter(Boolean)));
    const currencyNote = distinctCurrencies.length > 1
      ? `Note: source itineraries used different currencies (${distinctCurrencies.join(', ')}) — pricing was not converted, review before quoting.`
      : null;

    const destinations = Array.from(
      new Set(sources.map((s) => s.destination).filter((d): d is string => !!d)),
    );

    const mergedFrom = sources.map((s) => ({ id: s.id, title: s.title }));
    const sourceNotesBlock = [
      `Merged from: ${sources.map((s) => s.title).join(' + ')}.`,
      currencyNote,
    ].filter(Boolean).join('\n');

    const itinerary = this.repo.create({
      title: (title ?? '').trim() || `${sources.map((s) => s.title).join(' + ')} (Merged)`,
      destination: (destination ?? '').trim() || (destinations.length ? destinations.join(' + ') : null),
      fiscalYearId: sources[0].fiscalYearId ?? null,
      // A merged itinerary spans whatever CRM record(s) the sources came
      // from, which may differ — rather than arbitrarily picking one,
      // it's left unlinked and the office can relink it manually if
      // appropriate.
      leadId: null,
      customerId: null,
      quotationId: null,
      customerName: null,
      numberOfDays,
      groupSize: Math.max(1, ...sources.map((s) => s.groupSize || 1)),
      hasGitFitPricing,
      gitFitType: hasGitFitPricing ? (sources.find((s) => s.hasGitFitPricing)?.gitFitType ?? null) : null,
      hasAgentPricing,
      selectedAgentIds: Array.from(selectedAgentIdSet),
      hasTourLeader,
      tourLeaderCount: hasTourLeader ? sources.reduce((sum, s) => sum + (s.hasTourLeader ? (s.tourLeaderCount ?? 0) : 0), 0) : 0,
      tourLeaderRooms,
      hasMarkup,
      markupPercent: hasMarkup ? (sources.find((s) => s.hasMarkup)?.markupPercent ?? null) : null,
      startDate: startDates[0] ?? null,
      endDate: endDates[endDates.length - 1] ?? null,
      totalDays: numberOfDays,
      totalNights: numberOfDays > 0 ? numberOfDays - 1 : 0,
      status: 'draft',
      isLocked: false,
      days,
      reservations,
      noteLists,
      untitledSections,
      agentOverride: null,
      currency: sources[0].currency ?? 'USD',
      notes: sourceNotesBlock,
      mergedFrom,
      createdBy: currentUser?.id ?? null,
    });

    return this.repo.save(itinerary);
  }

  // ── Duplicate / Clone ────────────────────────────────────────────────────
  // "Clone this trip" — from the itinerary/all list. Makes an exact,
  // independent copy of a single itinerary the caller has view access to
  // (findOne() enforces this — see assertOwner): same days, pricing,
  // reservations, notes, agent/tour-leader/markup config, group size and
  // dates. Only what makes it a NEW draft record differs:
  //   - a fresh id, title suffixed " (Copy)" (or the caller's own title),
  //   - status reset to 'draft' and isLocked reset to false — a clone is a
  //     fresh starting point, never a locked "final version" of the source,
  //   - CRM links (leadId/customerId/quotationId) and mergedFrom are NOT
  //     copied — a clone is a standalone trip, not a continuation of the
  //     source's CRM trail, mirroring mergeItineraries' same rule,
  //   - createdBy is the caller who cloned it, not the original owner.
  async duplicateItinerary(
    id: string,
    title: string | undefined,
    currentUser?: RequestUser,
  ): Promise<Itinerary> {
    const source = await this.findOne(id, currentUser);

    // Deep-clone days/reservations/noteLists/untitledSections so edits on
    // the clone can never mutate the source's arrays/objects in place.
    const days: ItineraryDay[] = JSON.parse(JSON.stringify(source.days ?? []));
    const reservations = JSON.parse(JSON.stringify(source.reservations ?? []));
    const noteLists = JSON.parse(JSON.stringify(source.noteLists ?? []));
    const untitledSections = JSON.parse(JSON.stringify(source.untitledSections ?? []));
    const tourLeaderRooms = JSON.parse(JSON.stringify(source.tourLeaderRooms ?? []));

    const itinerary = this.repo.create({
      title: (title ?? '').trim() || `${source.title} (Copy)`,
      destination: source.destination ?? null,
      fiscalYearId: source.fiscalYearId ?? null,
      // A clone starts unlinked from any CRM record — same reasoning as
      // mergeItineraries: the source's Lead/Customer/Quotation trail
      // belongs to that specific booking process, not to every copy anyone
      // makes of it going forward. The office can relink manually if this
      // particular clone is meant to replace/extend that trail.
      leadId: null,
      customerId: null,
      quotationId: null,
      customerName: null,
      numberOfDays: source.numberOfDays,
      groupSize: source.groupSize,
      hasGitFitPricing: source.hasGitFitPricing,
      gitFitType: source.gitFitType ?? null,
      hasAgentPricing: source.hasAgentPricing,
      selectedAgentIds: source.selectedAgentIds ?? [],
      hasTourLeader: source.hasTourLeader,
      tourLeaderCount: source.tourLeaderCount ?? 0,
      tourLeaderRooms,
      hasMarkup: source.hasMarkup,
      markupPercent: source.markupPercent ?? null,
      startDate: source.startDate ?? null,
      endDate: source.endDate ?? null,
      totalDays: source.totalDays,
      totalNights: source.totalNights,
      status: 'draft',
      isLocked: false,
      days,
      reservations,
      noteLists,
      untitledSections,
      agentOverride: source.agentOverride ? JSON.parse(JSON.stringify(source.agentOverride)) : null,
      currency: source.currency ?? 'USD',
      notes: source.notes ?? null,
      mergedFrom: null,
      createdBy: currentUser?.id ?? null,
    });

    return this.repo.save(itinerary);
  }

  // ── WYSIWYG "Edit PDF" tab (CKEditor) ────────────────────────────────────
  // Lets the office author the itinerary document BEFORE a booking exists.
  // Mirrors BookingsService's equivalent methods, but reads live itinerary
  // days directly instead of a frozen booking snapshot.

  private async getImages(itineraryId: string): Promise<ItineraryPdfImage[]> {
    return this.pdfImageRepo.find({
      where: { itineraryId },
      order: { dayNumber: 'ASC', sortOrder: 'ASC' },
    });
  }

  async getWysiwygDocument(itineraryId: string, currentUser?: RequestUser) {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const images = await this.getImages(itineraryId);

    let bodyHtml = itinerary.pdfBodyHtml;
    if (!bodyHtml) {
      bodyHtml = await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], 'full', images);
    }

    return {
      itinerary,
      images,
      bodyHtml,
      // Last saved body of each itinerary type — the "Generated Itinerary" dropdown.
      ...pdfSavedVersionsView(itinerary.pdfSavedVersions),
      // Defaults come from the itinerary itself (title / route / dates) so a
      // brand-new cover already reads like the trip — see buildCoverHtml().
      coverTitle: itinerary.coverTitle ?? buildDefaultCoverTitle(itinerary),
      coverSubtitle: itinerary.coverSubtitle ?? buildDefaultCoverSubtitle(itinerary.days),
      // Read-only, always derived from the itinerary's start/end dates.
      coverDateLine: buildCoverDateLine(itinerary),
      // Cover proposal block. proposalFor / proposalValidity are the two
      // editable fields; the rest are read-only, pulled from the itinerary.
      proposalFor: itinerary.proposalFor ?? '',
      proposalValidity: itinerary.proposalValidity ?? '',
      proposalDate: buildProposalDateLabel(itinerary.createdAt),
      groupSize: itinerary.groupSize ?? null,
    };
  }

  async updatePdfContent(id: string, dto: UpdateItineraryPdfDto, currentUser?: RequestUser): Promise<Itinerary> {
    // Deliberately NOT guarded by assertNotLocked(): the PDF (cover text, body, saved versions) stays editable on a
    // verified & locked itinerary. The lock still protects the plan itself (update / savePlan / deleteDay / remove).
    const itinerary = await this.findOne(id, currentUser);

    if (dto.coverTitle !== undefined) itinerary.coverTitle = dto.coverTitle;
    if (dto.coverSubtitle !== undefined) itinerary.coverSubtitle = dto.coverSubtitle;
    if (dto.proposalFor !== undefined) itinerary.proposalFor = dto.proposalFor.trim() || null;
    if (dto.proposalValidity !== undefined) itinerary.proposalValidity = dto.proposalValidity.trim() || null;
    if (dto.pdfBodyHtml !== undefined) {
      itinerary.pdfBodyHtml = dto.pdfBodyHtml;
      if (dto.pdfVersionLevel) {
        itinerary.pdfSavedVersions = withSavedPdfVersion(itinerary.pdfSavedVersions, dto.pdfVersionLevel, dto.pdfBodyHtml);
      }
    }
    itinerary.pdfGeneratedAt = new Date();

    return this.repo.save(itinerary);
  }

  /** Regenerates the body content from the live itinerary, discarding manual edits. */
  async regenerateDefaultBody(id: string, detailLevel: BodyDetailLevel = 'full', currentUser?: RequestUser): Promise<{ bodyHtml: string }> {
    const itinerary = await this.findOne(id, currentUser);
    const images = await this.getImages(id);
    return { bodyHtml: await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], detailLevel, images) };
  }

  /**
   * "Generate with AI" on the Edit PDF page — takes the editor's *current*
   * body HTML (same live-state convention as getPdfBuffer's `overrides` /
   * POST :id/pdf/live), rephrases everything except the ITINERARY and
   * ACCOMMODATION sections via ChatGPT, and returns the result. Purely a
   * transform of the input; nothing is read from or written to the
   * itinerary in the database other than the 404 existence check — the
   * office still has to click "Save" separately to persist it, same as a
   * manual edit or a "Regenerate from Itinerary" run.
   */
  async aiRephraseBody(
    id: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    mode: AiRephraseMode = 'rephrase',
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    const rephrased = await this.aiService.rephraseBodyHtml(bodyHtml, detailLevel, tone, mode);
    return { bodyHtml: rephrased };
  }

  /**
   * "Fill page gaps" — new text for days of the Day by Day Itinerary that have empty space under them on their page
   * (see dayGapFiller.ts in the frontend, which measures the space and places the text). A pure transform of what
   * is posted: nothing is read from or written to the itinerary. Days the AI could not write are left out.
   */
  async aiFillDayGaps(
    id: string,
    dto: AiDayFillDto,
    currentUser?: RequestUser,
  ): Promise<{ days: { dayNumber: number; paragraphs: string[] }[] }> {
    await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    return { days: await this.aiService.generateDayGapTextList(dto) };
  }

  /** The prompt behind the Trip Summary route map, built from the itinerary's current days. Read-only. */
  async getRouteMapPrompt(id: string, currentUser?: RequestUser): Promise<{ prompt: string }> {
    const itinerary = await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    return { prompt: this.pdfService.buildRouteMapPromptFor(itinerary, itinerary.days ?? []) };
  }

  /** Draws a new route map from an edited prompt. A pure transform of the posted prompt: nothing is saved. */
  async generateRouteMap(id: string, prompt: string, currentUser?: RequestUser): Promise<{ src: string }> {
    await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    return this.pdfService.generateRouteMapFromPrompt(prompt);
  }

  /** Streaming twin of aiRephraseBody — see ItineraryAiService#rephraseBodyHtmlStream. */
  async aiRephraseBodyStream(
    id: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    onChunk?: (delta: string) => void,
    mode: AiRephraseMode = 'rephrase',
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    await this.findOne(id, currentUser); // 404s if missing, 403s if not owner
    const rephrased = await this.aiService.rephraseBodyHtmlStream(bodyHtml, detailLevel, tone, onChunk, mode);
    return { bodyHtml: rephrased };
  }

  /**
   * Returns the newly-created image explicitly (`image`), not just the full
   * re-fetched list (`images`) — callers that need to know exactly which
   * image was just uploaded (e.g. the CKEditor upload adapter, which must
   * hand back *that* image's URL to the editor) previously guessed by
   * reading `images[images.length - 1]` off the full list. That list is
   * sorted `dayNumber ASC, sortOrder ASC` (see getImages), NOT by upload
   * recency, so "last in the array" only ever coincidentally matched "just
   * uploaded":
   *   - The cover image (`dayNumber: null`) sorts LAST under Postgres's
   *     default NULLS LAST for ASC — so the instant an itinerary has a cover
   *     photo, uploading ANY content image made `images[images.length - 1]`
   *     resolve to the *cover* image instead, and the editor inserted the
   *     cover photo in place of the image the office had just added.
   *   - Even without a cover image, a content image (`dayNumber: 0`) sorts
   *     BEFORE any per-day image (`dayNumber >= 1`), so on an itinerary that
   *     already has a day photo, the same lookup would resolve to that day's
   *     photo instead — same bug, different trigger.
   * Returning the created row directly sidesteps sort order entirely.
   */
  async addImage(
    itineraryId: string,
    imageUrl: string,
    dayNumber: number | null,
    caption?: string,
    currentUser?: RequestUser,
    // ── Gallery slot (dayNumber === 0 only) ──────────────────────────────
    // The "Images" panel on the Edit PDF page (see GalleryImagesPanel in
    // ItineraryPdfEditor.tsx) lets the office pick how many extra photos to
    // scatter through the document (0-10) and upload one per numbered slot.
    // Those slots reuse the `dayNumber = 0` bucket (previously the "legacy
    // free-floating content image" row shape — see ItineraryPdfImage's doc
    // comment) with `sortOrder` repurposed as the 1-based slot number
    // instead of an upload-order counter. `slotIndex` is that slot number;
    // it's REQUIRED to be treated as a system-managed SLOT exactly like a
    // per-day photo (see the dayNumber > 0 branch below) — uploading again
    // into the same slot replaces whatever was there, it never piles up a
    // second row. Omitted (undefined) for the cover (dayNumber: null) and
    // for real per-day photos (dayNumber > 0), which don't use it.
    slotIndex?: number,
  ): Promise<{ image: ItineraryPdfImage; images: ItineraryPdfImage[] }> {
    // PDF images stay editable on a locked itinerary (see updatePdfContent) — no assertNotLocked() here.
    await this.findOne(itineraryId, currentUser); // 404s if missing, 403s if not owner

    // Cover image (dayNumber === null) — same system-managed SLOT semantics
    // as a per-day photo above: there is exactly one cover photo per
    // itinerary (see ItineraryPdfImage's doc comment), so uploading a new
    // one REPLACES whatever was there instead of leaving the old row
    // behind. Without this, `images.find(i => i.dayNumber === null)` on the
    // frontend could keep resolving to a stale cover row depending on sort
    // order — which reads to the office as "my new cover upload didn't
    // take" even though the upload itself succeeded.
    if (dayNumber === null) {
      const previous = await this.pdfImageRepo.find({ where: { itineraryId, dayNumber: IsNull() } });
      if (previous.length) await this.pdfImageRepo.remove(previous);
    }

    // Real per-day photos (dayNumber > 0 — see ItineraryPdfImage's doc
    // comment; null is the cover, 0 is the gallery/legacy bucket) are a
    // system-managed SLOT, not a gallery: the "Edit PDF" page auto-places
    // exactly one fixed-position image per day (see buildDayImageFigure in
    // itinerary-pdf.service.ts) and the office can only ever swap which
    // photo fills that slot, never add a second one alongside it or move
    // it. So uploading a new photo for a day that already has one REPLACES
    // it here, instead of piling up extra rows that buildDefaultBodyHtml's
    // dayImageMap (last-one-wins on a Map) would silently ignore anyway —
    // this keeps the images table itself an accurate 1:1 reflection of
    // "what's actually shown for this day".
    if (dayNumber != null && dayNumber > 0) {
      const previous = await this.pdfImageRepo.find({ where: { itineraryId, dayNumber } });
      if (previous.length) await this.pdfImageRepo.remove(previous);
    }

    // Gallery slot upload — same replace-on-upload semantics as a per-day
    // photo above, scoped to `dayNumber = 0 AND sortOrder = slotIndex`
    // instead of just `dayNumber`, since dayNumber alone no longer
    // identifies a single row once there can be several gallery images.
    //
    // `dayNumber = -1` is the same slot mechanism for the five built-in
    // section photos (Namaste from Nepal / Trip Summary / Trip Highlights —
    // see SECTION_PHOTO_SLOTS in ItineraryPdfEditor.tsx): `sortOrder` is the
    // 1-based section slot number, one row per slot, replaced on re-upload.
    // Kept in its own bucket so it can never collide with the cover (null),
    // the gallery (0) or a real day (> 0).
    //
    // `dayNumber = -2` is the same again for the two header/cover logos:
    // `sortOrder` 1 = left logo, 2 = right logo (see LOGO_BUCKET in
    // ItineraryPdfEditor.tsx and headerLogosFromImages in
    // itinerary-pdf.service.ts).
    if ((dayNumber === 0 || dayNumber === -1 || dayNumber === -2) && slotIndex != null) {
      const previous = await this.pdfImageRepo.find({ where: { itineraryId, dayNumber, sortOrder: slotIndex } });
      if (previous.length) await this.pdfImageRepo.remove(previous);
      const image = await this.pdfImageRepo.save(
        this.pdfImageRepo.create({
          itineraryId,
          dayNumber,
          imageUrl,
          caption: caption ?? null,
          sortOrder: slotIndex,
        }),
      );
      return { image, images: await this.getImages(itineraryId) };
    }

    const count = await this.pdfImageRepo.count({ where: { itineraryId } });
    const image = await this.pdfImageRepo.save(
      this.pdfImageRepo.create({
        itineraryId,
        dayNumber,
        imageUrl,
        caption: caption ?? null,
        sortOrder: count,
      }),
    );
    return { image, images: await this.getImages(itineraryId) };
  }

  async removeImage(itineraryId: string, imageId: string, currentUser?: RequestUser): Promise<ItineraryPdfImage[]> {
    // PDF images stay editable on a locked itinerary (see updatePdfContent) — no assertNotLocked() here.
    await this.findOne(itineraryId, currentUser); // 404s if missing, 403s if not owner
    const image = await this.pdfImageRepo.findOne({ where: { id: imageId, itineraryId } });
    if (!image) throw new NotFoundException('Image not found on this itinerary');
    await this.pdfImageRepo.remove(image);
    return this.getImages(itineraryId);
  }

  async listImages(itineraryId: string, currentUser?: RequestUser) {
    await this.findOne(itineraryId, currentUser);
    return this.getImages(itineraryId);
  }

  /**
   * @param overrides Live (possibly unsaved) editor content — coverTitle /
   * coverSubtitle / pdfBodyHtml — from the "Edit PDF" page's POST :id/pdf/live
   * endpoint. When a field is provided here, it's used for this render only
   * and is NOT written back to `itinerary` in the database; this is what
   * lets "Download PDF" match the live preview exactly without requiring a
   * "Save" first. Omitted entirely (undefined) by every other caller (the
   * GET :id/pdf route, and Bookings#getPdfBuffer), which keeps their
   * existing "render whatever's persisted" behavior unchanged.
   */
  async getPdfBuffer(
    itineraryId: string,
    overrides?: { coverTitle?: string; coverSubtitle?: string; proposalFor?: string; proposalValidity?: string; pdfBodyHtml?: string },
    currentUser?: RequestUser,
  ): Promise<Buffer> {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const images = await this.getImages(itineraryId);
    const coverImage = images.find((i) => i.dayNumber === null);
    const headerLogos = headerLogosFromImages(images);

    if (overrides?.coverTitle !== undefined) itinerary.coverTitle = overrides.coverTitle;
    if (overrides?.coverSubtitle !== undefined) itinerary.coverSubtitle = overrides.coverSubtitle;
    if (overrides?.proposalFor !== undefined) itinerary.proposalFor = overrides.proposalFor.trim() || null;
    if (overrides?.proposalValidity !== undefined) itinerary.proposalValidity = overrides.proposalValidity.trim() || null;

    // Body resolution, in priority order:
    //   1. `overrides.pdfBodyHtml` — the live editor's current content, if
    //      this call came from the "Download PDF" button on the edit page.
    //   2. `itinerary.pdfBodyHtml` — whatever was last persisted with Save.
    //   3. Generated fresh from the live itinerary — covers the case where
    //      the editor has never been opened/saved for this itinerary at
    //      all. Same fallback getWysiwygDocument() uses for the preview, so
    //      a first-ever download still matches instead of coming back with
    //      a genuinely empty body.
    itinerary.pdfBodyHtml =
      overrides?.pdfBodyHtml ??
      itinerary.pdfBodyHtml ??
      (await this.pdfService.buildDefaultBodyHtml(itinerary, itinerary.days ?? [], 'full', images));

    return this.pdfService.renderWysiwygPdfBuffer(itinerary, coverImage?.imageUrl ?? null, headerLogos);
  }

  /**
   * Renders the itinerary PDF at a given detail level — same generator the
   * "Regenerate from Itinerary" dropdown on the Edit PDF page uses (see
   * BodyDetailLevel), always built fresh from the live itinerary. This
   * intentionally does NOT fall back to whatever body the office last saved
   * in `itinerary.pdfBodyHtml` — the Plan page's "Send Email" action always
   * attaches a freshly rendered document at whichever level was picked in
   * the compose modal's "PDF version" toggle (see sendPlanEmail below),
   * regardless of what's currently open in the editor. Nothing is written
   * back to the database; the itinerary entity is only mutated in-memory
   * for this one render, same convention as getPdfBuffer's `overrides`
   * above.
   */
  private async getEmailAttachmentPdfBuffer(
    itineraryId: string,
    detailLevel: BodyDetailLevel,
    currentUser?: RequestUser,
  ): Promise<Buffer> {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const images = await this.getImages(itineraryId);
    const coverImage = images.find((i) => i.dayNumber === null);

    itinerary.pdfBodyHtml = await this.pdfService.buildDefaultBodyHtml(
      itinerary,
      itinerary.days ?? [],
      detailLevel,
      images,
    );

    return this.pdfService.renderWysiwygPdfBuffer(itinerary, coverImage?.imageUrl ?? null, headerLogosFromImages(images));
  }

  /**
   * Resolves the agent(s) selected on the Overview tab (`selectedAgentIds`)
   * down to a deduped list of email addresses. Shared by the preview
   * endpoint (to seed the compose modal's "To" field) and used as a
   * fallback if the modal is ever opened with nothing typed yet.
   */
  private async resolveDefaultToEmails(itinerary: Itinerary): Promise<string[]> {
    const selectedAgentIds = itinerary.selectedAgentIds ?? [];
    if (!selectedAgentIds.length) return [];

    const agents = await this.agentRepo.find({ where: { id: In(selectedAgentIds) } });
    const seen = new Set<string>();
    const toEmails: string[] = [];
    for (const agent of agents) {
      const email = agent.emailId?.trim();
      if (!email) continue;
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      toEmails.push(email);
    }
    return toEmails;
  }

  /** Very small {{placeholder}} substitution for template subjects/bodies. */
  private applyTemplateMergeFields(text: string, itinerary: Itinerary): string {
    const fields: Record<string, string> = {
      itineraryTitle: itinerary.title,
      destination: itinerary.destination ?? '',
      groupSize: String(itinerary.groupSize ?? ''),
      totalDays: String(itinerary.totalDays ?? ''),
    };
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => fields[key] ?? match);
  }

  /**
   * GET :id/email-preview — seeds the "Send Email" compose modal on the
   * Plan page with a sensible starting point: the default "itinerary"
   * category template (subject/body with merge fields applied), the
   * agent(s) already selected on Overview as the default "To" list, and
   * every available template so the office can switch between them
   * client-side without another round trip.
   */
  async getSendEmailPreview(itineraryId: string, currentUser?: RequestUser): Promise<{
    to: string[];
    subject: string;
    bodyHtml: string;
    replyTo: string | null;
    attachmentFilename: string;
    templateId: string | null;
    templates: Awaited<ReturnType<EmailTemplateService['findAll']>>;
  }> {
    const itinerary = await this.findOne(itineraryId, currentUser);
    const [toEmails, templates, defaultTemplate] = await Promise.all([
      this.resolveDefaultToEmails(itinerary),
      this.emailTemplateService.findAll('itinerary'),
      this.emailTemplateService.findDefault('itinerary'),
    ]);

    const subject = defaultTemplate
      ? this.applyTemplateMergeFields(defaultTemplate.subject, itinerary)
      : `${itinerary.title} — Itinerary`;
    const bodyHtml = defaultTemplate
      ? this.applyTemplateMergeFields(defaultTemplate.bodyHtml, itinerary)
      : `<p>Please find attached the itinerary for ${itinerary.destination ?? itinerary.title}.</p>`;

    return {
      to: toEmails,
      subject,
      bodyHtml,
      replyTo: null,
      attachmentFilename: `${itinerary.title}-itinerary.pdf`,
      templateId: defaultTemplate?.id ?? null,
      templates,
    };
  }

  /**
   * "Send Email" on the Plan page — sends whatever the office finalized in
   * the compose modal (To/CC/Reply-To/Subject/Body) and attaches the
   * itinerary PDF at `dto.pdfDetailLevel` (the "PDF version" toggle in the
   * Attachment section — defaults to Short Detail when omitted, matching
   * this action's behavior before that toggle existed). Every attempt —
   * success or failure — is written to EmailLog so the Sent Emails page has
   * a complete record, even when the SMTP send itself throws.
   */
  async sendPlanEmail(
    itineraryId: string,
    dto: SendItineraryEmailDto,
    sentBy?: { id: string | null; name: string | null },
    currentUser?: RequestUser,
  ): Promise<{ sentTo: string[] }> {
    const itinerary = await this.findOne(itineraryId, currentUser);

    const toEmails = (dto.to ?? []).map((e) => e.trim()).filter(Boolean);
    if (!toEmails.length) {
      throw new BadRequestException('Add at least one recipient before sending.');
    }

    const ccEmails = (dto.cc ?? []).map((e) => e.trim()).filter(Boolean);
    // BCC is delivery-only (not shown to other recipients, not stored on the
    // email log like `to`/`cc` — see EmailLog entity, which has no bcc
    // column) so a bcc'd address never leaks into the CRM activity trail.
    const bccEmails = (dto.bcc ?? []).map((e) => e.trim()).filter(Boolean);
    const subject = dto.subject?.trim() || `${itinerary.title} — Itinerary`;
    const bodyHtml = dto.bodyHtml ?? `<p>Please find attached the itinerary for ${itinerary.destination ?? itinerary.title}.</p>`;
    const pdfDetailLevel: BodyDetailLevel = dto.pdfDetailLevel === 'full' ? 'full' : 'short';
    const attachmentFilename = `${itinerary.title}-itinerary.pdf`;

    let templateName: string | null = null;
    let designKey: string = DEFAULT_EMAIL_DESIGN_KEY;
    if (dto.templateId) {
      try {
        const template = await this.emailTemplateService.findOne(dto.templateId);
        templateName = template.name;
        designKey = template.design ?? DEFAULT_EMAIL_DESIGN_KEY;
      } catch {
        templateName = null;
      }
    }

    // Wrap the office's edited content in the template's visual shell
    // (header banner, accent color, footer) — this is what actually gets
    // sent and what's stored on the log, since it's what the message
    // literally said. The compose modal only ever edits the inner content;
    // the office never sees or edits this wrapper HTML directly.
    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(sentBy?.id, dto.includeSignature);

    const designedHtml = renderDesignedEmailHtml({
      design: designKey,
      subjectLine: subject,
      bodyHtml: signature ? signature.appendTo(bodyHtml) : bodyHtml,
    });

    // ── Recipient classification (B2B agent vs B2C customer/lead) ──────────
    // Drives the CRM's "Email Logs" view (which itinerary was sent to which
    // customer, and whether that customer is a B2B agent or a B2C
    // lead/customer). An itinerary is treated as a B2B send when agent
    // pricing is switched on and at least one agent is selected — that's
    // the same signal the "QUOTES FOR LAND PACKAGE" PDF section and the
    // Agent 360 Itineraries tab already key off of. Otherwise it falls back
    // to the B2C customer/lead link, and finally to 'other' for one-off
    // addresses with no CRM link at all.
    let recipientType: 'b2c_customer' | 'b2b_agent' | 'other' = 'other';
    let recipientName: string | null = null;
    let recipientAgentId: string | null = null;
    if (itinerary.hasAgentPricing && itinerary.selectedAgentIds?.length) {
      recipientType = 'b2b_agent';
      recipientAgentId = itinerary.selectedAgentIds[0];
      const agent = await this.agentRepo.findOne({ where: { id: recipientAgentId } });
      recipientName = agent?.name ?? null;
    } else if (itinerary.customerId || itinerary.leadId) {
      recipientType = 'b2c_customer';
      recipientName = itinerary.customerName ?? null;
    }

    const logBase = {
      sourceType: 'itinerary',
      department: 'itinerary',
      itineraryId: itinerary.id,
      sourceTitle: itinerary.title,
      templateId: dto.templateId ?? null,
      templateName,
      design: designKey,
      to: toEmails,
      cc: ccEmails,
      replyTo: dto.replyTo ?? null,
      subject,
      bodyHtml: signature ? signature.forLog(designedHtml) : designedHtml,
      attachmentFilename,
      sentByUserId: sentBy?.id ?? null,
      sentByName: sentBy?.name ?? null,
      recipientType,
      recipientName,
      customerId: itinerary.customerId ?? null,
      leadId: itinerary.leadId ?? null,
      agentId: recipientAgentId,
    };

    // Send AS the office user who clicked "Send Email", not a shared system
    // mailbox — see UserGmailCredential's doc comment. sentBy.id is only
    // undefined for an unauthenticated/system call (no user to send as), in
    // which case senderOverride stays undefined and MailService falls back
    // to the shared SMTP_* config exactly as before this feature existed.
    const senderCredential = sentBy?.id ? await this.gmailCredentialService.getCredentialForSend(sentBy.id) : null;
    // No personal Gmail connected? The email goes out through the shared company mailbox instead, with this
    // user's name and Reply-To (see sharedSenderIdentity) — it is no longer blocked.
    const identity = sharedSenderIdentity({ name: sentBy?.name, email: currentUser?.email }, !!senderCredential);

    try {
      const pdfBuffer = await this.getEmailAttachmentPdfBuffer(itineraryId, pdfDetailLevel, currentUser);

      await this.mailService.send({
        to: toEmails,
        cc: ccEmails.length ? ccEmails : undefined,
        bcc: bccEmails.length ? bccEmails : undefined,
        subject,
        html: designedHtml,
        attachments: [
          {
            filename: attachmentFilename,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
          ...(signature ? [signature.attachment] : []),
        ],
        senderOverride: senderCredential
          ? { ...senderCredential, displayName: sentBy?.name ?? undefined }
          : undefined,
        ...identity,
        // The compose modal has a Reply-To field (it is stored on the log) — it was never actually applied to the email.
        ...(dto.replyTo ? { replyTo: dto.replyTo } : {}),
      });

      await this.emailLogService.record({
        ...logBase,
        attachments: [{ filename: attachmentFilename, content: pdfBuffer, contentType: 'application/pdf' }],
        status: EmailLogStatus.SENT,
      });

      // Unified activity trail (CRM funnel Phase 2): every real send shows
      // up on the linked lead/customer's — or, for B2B, the agent's —
      // timeline automatically, not just manually-logged emails.
      //
      // Fix: this previously only fired for `itinerary.leadId ||
      // itinerary.customerId`, so an agent-priced (B2B) itinerary with no
      // customer/lead link left zero CRM trail on send — the Agent 360
      // "Timeline" tab (which reads from this same Communication table via
      // findByAgent) would silently never show itinerary emails. Now also
      // fires whenever a recipient agent was resolved above.
      //
      // Best-effort and non-fatal — the email has already gone out and been
      // recorded in EmailLog above, so a CRM logging hiccup shouldn't
      // surface as a failed send to the office.
      if (itinerary.leadId || itinerary.customerId || recipientAgentId) {
        try {
          await this.communicationsService.logEmail({
            customerId: itinerary.customerId ?? undefined,
            leadId: itinerary.leadId ?? undefined,
            agentId: recipientAgentId ?? undefined,
            subject,
            message: `Itinerary PDF sent to ${toEmails.join(', ')} (${itinerary.title}).`,
            templateId: dto.templateId,
            sentBy: sentBy?.id ?? null,
          });
        } catch { /* CRM activity logging is best-effort */ }
      }

      return { sentTo: toEmails };
    } catch (err: any) {
      await this.emailLogService.record({
        ...logBase,
        status: EmailLogStatus.FAILED,
        errorMessage: err?.message ?? 'Failed to send email',
      });
      throw err;
    }
  }
}