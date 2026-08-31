import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, ILike, In, LessThanOrEqual, Repository } from 'typeorm';
import { Lead, LeadStatus } from '../entities/lead.entity';
import { Quotation, QuotationStatus } from '../entities/quotation.entity';
import { CustomerDocument } from '../entities/customer-document.entity';
import { CustomerFamilyMember } from '../entities/customer-family-member.entity';
import { Booking, BookingStatus } from '../../bookings/entities/booking.entity';

/**
 * Phase 5 — CRM analytics.
 *
 * Extends the existing lead-temperature stats on crm/page.tsx rather than
 * standing up a separate reporting module (per the phase spec). This lives
 * inside the existing crm module — same pattern as LeadsService.getLeadStats()
 * — and reuses the id chain Phase 1 wired up (Lead → Quotation → Itinerary →
 * Booking) plus the Phase 3 reminder fields, without creating any new tables
 * or duplicating the schedulers' notification logic.
 *
 * Booking lives in booking_schema (a different Nest module), so rather than
 * importing BookingsModule here — which would create a circular dependency,
 * since BookingsModule already imports CrmModule to call
 * QuotationsService#convertToBooking — this service takes a direct,
 * read-only repository injection for Booking. Booking is registered in
 * CrmModule's TypeOrmModule.forFeature() the same way User already is, for
 * the exact same reason (a read-only cross-module lookup, no write access,
 * no ownership of the entity).
 */
@Injectable()
export class CrmAnalyticsService {
  constructor(
    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,

    @InjectRepository(Quotation)
    private readonly quotationRepository: Repository<Quotation>,

    @InjectRepository(CustomerDocument)
    private readonly documentRepository: Repository<CustomerDocument>,

    @InjectRepository(CustomerFamilyMember)
    private readonly familyMemberRepository: Repository<CustomerFamilyMember>,

    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
  ) {}

  // Mirrors the "closed" bucketing used for win-rate/time-to-close below,
  // and for the funnel's "won" value.
  private readonly WON_STATUSES = [QuotationStatus.ACCEPTED, QuotationStatus.CONVERTED];
  private readonly LOST_STATUSES = [QuotationStatus.REJECTED, QuotationStatus.EXPIRED];
  // Same open-quotation bucket the QuotationExpiryScheduler reminds on.
  private readonly OPEN_QUOTATION_STATUSES = [QuotationStatus.DRAFT, QuotationStatus.SENT, QuotationStatus.VIEWED];
  // Same active-lead bucket LeadFollowUpScheduler reminds on.
  private readonly ACTIVE_LEAD_STATUSES = [
    LeadStatus.NEW,
    LeadStatus.CONTACTED,
    LeadStatus.QUALIFIED,
    LeadStatus.PROPOSAL_SENT,
    LeadStatus.NEGOTIATION,
  ];
  // Every non-cancelled booking status — cancelled bookings' revenue never
  // materialized, so they're excluded from the funnel's revenue figure.
  private readonly REVENUE_BOOKING_STATUSES = [
    BookingStatus.DRAFT,
    BookingStatus.TENTATIVE,
    BookingStatus.CONFIRMED,
    BookingStatus.PARTIALLY_PAID,
    BookingStatus.FULLY_PAID,
    BookingStatus.IN_PROGRESS,
    BookingStatus.COMPLETED,
  ];

  /**
   * Combined payload for the CRM analytics page — one round trip for the
   * three heavier reports (item 1–3). Reminders (item 4) are served
   * separately via getUpcomingReminders() since the main dashboard widget
   * only needs that lightweight piece, not the full pipeline/funnel compute.
   */
  async getAnalytics() {
    const [pipelineByStage, funnelBySource, quotationConversion] = await Promise.all([
      this.getPipelineByStage(),
      this.getFunnelBySource(),
      this.getQuotationConversion(),
    ]);
    return { pipelineByStage, funnelBySource, quotationConversion };
  }

  // ── Item 1: Pipeline value by stage (Lead status × Quotation status) ───────

  async getPipelineByStage() {
    const leadRows = await this.leadRepository
      .createQueryBuilder('lead')
      .select('lead.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('lead.status')
      .getRawMany();

    // Quotation "value" is currency-specific — we don't convert currencies
    // (no FX-rate integration in this phase), so each stage is broken down
    // per currency rather than collapsed into one number, same principle as
    // how booking/vendor amounts are always shown with their own currency
    // elsewhere in the app.
    const quotationRows = await this.quotationRepository
      .createQueryBuilder('q')
      .select('q.status', 'status')
      .addSelect('q.currency', 'currency')
      .addSelect('COUNT(*)', 'count')
      .addSelect('SUM(q.totalAmount)', 'totalValue')
      .groupBy('q.status')
      .addGroupBy('q.currency')
      .getRawMany();

    const quotationsByStage = new Map<
      string,
      { status: string; count: number; valueByCurrency: Record<string, number> }
    >();
    for (const row of quotationRows) {
      const status = row.status as string;
      const bucket = quotationsByStage.get(status) ?? { status, count: 0, valueByCurrency: {} };
      bucket.count += Number(row.count);
      bucket.valueByCurrency[row.currency] = (bucket.valueByCurrency[row.currency] ?? 0) + Number(row.totalValue);
      quotationsByStage.set(status, bucket);
    }

    return {
      leadsByStatus: leadRows.map((r) => ({ status: r.status, count: Number(r.count) })),
      quotationsByStatus: Array.from(quotationsByStage.values()),
    };
  }

  // ── Item 2: Lead-source → won-quotation-value → actual booking revenue ────

  async getFunnelBySource() {
    // Step 1 — every lead's source, plus the customer id it converted to (if
    // any), so we can attribute quotations/bookings raised against the
    // resulting Customer record back to the originating lead source.
    const leads = await this.leadRepository.find({
      select: ['id', 'source', 'convertedToCustomerId'],
    });

    const sourceByLeadId = new Map<string, string>();
    const sourceByCustomerId = new Map<string, string>();
    for (const lead of leads) {
      sourceByLeadId.set(lead.id, lead.source);
      if (lead.convertedToCustomerId) sourceByCustomerId.set(lead.convertedToCustomerId, lead.source);
    }

    const resolveSource = (leadId: string | null, customerId: string | null): string | null => {
      if (leadId && sourceByLeadId.has(leadId)) return sourceByLeadId.get(leadId)!;
      if (customerId && sourceByCustomerId.has(customerId)) return sourceByCustomerId.get(customerId)!;
      return null;
    };

    // Step 2 — won quotations (ACCEPTED/CONVERTED), attributed to a source.
    const wonQuotations = await this.quotationRepository.find({
      where: { status: In(this.WON_STATUSES) },
      select: ['id', 'leadId', 'customerId', 'totalAmount', 'currency'],
    });

    const wonValueBySource = new Map<string, Record<string, number>>();
    // Which quotation ids belong to which source, so bookings can be
    // attributed via quotationId (the most precise link) before falling
    // back to leadId directly.
    const sourceByQuotationId = new Map<string, string>();

    for (const q of wonQuotations) {
      const source = resolveSource(q.leadId, q.customerId);
      if (!source) continue;
      sourceByQuotationId.set(q.id, source);
      const bucket = wonValueBySource.get(source) ?? {};
      bucket[q.currency] = (bucket[q.currency] ?? 0) + Number(q.totalAmount);
      wonValueBySource.set(source, bucket);
    }

    // Step 3 — actual booking revenue, attributed the same way. Excludes
    // CANCELLED bookings since that revenue never materialized.
    const bookings = await this.bookingRepository.find({
      where: { status: In(this.REVENUE_BOOKING_STATUSES) },
      select: ['id', 'leadId', 'quotationId', 'totalAmount', 'currency'],
    });

    const bookingRevenueBySource = new Map<string, Record<string, number>>();
    for (const b of bookings) {
      const source =
        (b.quotationId && sourceByQuotationId.get(b.quotationId)) || resolveSource(b.leadId, null) || null;
      if (!source) continue;
      const bucket = bookingRevenueBySource.get(source) ?? {};
      bucket[b.currency] = (bucket[b.currency] ?? 0) + Number(b.totalAmount);
      bookingRevenueBySource.set(source, bucket);
    }

    // Step 4 — lead counts by source, for context (how many leads produced
    // this revenue).
    const leadCountBySource = new Map<string, number>();
    for (const lead of leads) {
      leadCountBySource.set(lead.source, (leadCountBySource.get(lead.source) ?? 0) + 1);
    }

    const allSources = new Set<string>([
      ...leadCountBySource.keys(),
      ...wonValueBySource.keys(),
      ...bookingRevenueBySource.keys(),
    ]);

    return Array.from(allSources).map((source) => ({
      source,
      leadCount: leadCountBySource.get(source) ?? 0,
      wonQuotationValueByCurrency: wonValueBySource.get(source) ?? {},
      bookingRevenueByCurrency: bookingRevenueBySource.get(source) ?? {},
    }));
  }

  // ── Item 3: Quotation win-rate and average time-to-close ───────────────────

  async getQuotationConversion() {
    const quotations = await this.quotationRepository.find({
      where: { status: In([...this.WON_STATUSES, ...this.LOST_STATUSES]) },
      select: ['status', 'sentAt', 'respondedAt', 'convertedAt'],
    });

    const won = quotations.filter((q) => this.WON_STATUSES.includes(q.status));
    const lost = quotations.filter((q) => this.LOST_STATUSES.includes(q.status));
    const closedTotal = won.length + lost.length;

    // Close date is respondedAt when set; CONVERTED quotations sometimes
    // skip straight from SENT to CONVERTED (via "Build Itinerary" → booking)
    // without an explicit respondedAt, so fall back to convertedAt for those.
    const closeDurationsDays: number[] = [];
    for (const q of quotations) {
      if (!q.sentAt) continue;
      const closedAt = q.respondedAt ?? q.convertedAt;
      if (!closedAt) continue;
      const days = (new Date(closedAt).getTime() - new Date(q.sentAt).getTime()) / 86_400_000;
      if (days >= 0) closeDurationsDays.push(days);
    }

    const avgTimeToCloseDays = closeDurationsDays.length
      ? Number((closeDurationsDays.reduce((a, b) => a + b, 0) / closeDurationsDays.length).toFixed(1))
      : null;

    return {
      wonCount: won.length,
      lostCount: lost.length,
      winRate: closedTotal > 0 ? Number(((won.length / closedTotal) * 100).toFixed(1)) : 0,
      avgTimeToCloseDays,
    };
  }

  // ── Item 4: Upcoming reminders summary ──────────────────────────────────────
  // A forward-looking count for the crm/page.tsx card and the main dashboard
  // widget — deliberately a wider look-ahead window than the schedulers'
  // exact trigger dates (which fire once, on a specific day out), since this
  // is a "what's coming up" summary rather than a notification trigger. Reads
  // the same source-of-truth fields as the Phase 3 schedulers; doesn't touch
  // NotificationService or create any activity rows.

  async getUpcomingReminders() {
    const todayStr = this.dateString(0);
    const weekOutStr = this.dateString(7);
    const twoWeeksOutStr = this.dateString(14);
    const monthOutStr = this.dateString(30);

    const [overdueFollowUps, dueThisWeekFollowUps] = await Promise.all([
      this.leadRepository.count({
        where: { nextFollowUpDate: LessThanOrEqual(todayStr) as any, status: In(this.ACTIVE_LEAD_STATUSES) },
      }),
      this.leadRepository.count({
        where: {
          nextFollowUpDate: Between(todayStr, weekOutStr) as any,
          status: In(this.ACTIVE_LEAD_STATUSES),
        },
      }),
    ]);

    const expiringQuotations = await this.quotationRepository.find({
      where: { validTill: Between(todayStr, twoWeeksOutStr) as any, status: In(this.OPEN_QUOTATION_STATUSES) },
      select: ['totalAmount', 'currency'],
    });
    const expiringQuotationsValueByCurrency: Record<string, number> = {};
    for (const q of expiringQuotations) {
      expiringQuotationsValueByCurrency[q.currency] =
        (expiringQuotationsValueByCurrency[q.currency] ?? 0) + Number(q.totalAmount);
    }

    const [expiringDocsCount, expiringPassportsCount] = await Promise.all([
      this.documentRepository.count({
        where: [
          { expiryDate: Between(todayStr, monthOutStr) as any, documentType: ILike('%passport%') },
          { expiryDate: Between(todayStr, monthOutStr) as any, documentType: ILike('%visa%') },
        ],
      }),
      this.familyMemberRepository.count({
        where: { passportExpiry: Between(todayStr, monthOutStr) as any },
      }),
    ]);

    return {
      followUps: { overdue: overdueFollowUps, dueThisWeek: dueThisWeekFollowUps },
      quotationsExpiring: {
        count: expiringQuotations.length,
        totalValueByCurrency: expiringQuotationsValueByCurrency,
        windowDays: 14,
      },
      documentsExpiring: {
        count: expiringDocsCount + expiringPassportsCount,
        windowDays: 30,
      },
    };
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private dateString(daysOffset: number): string {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + daysOffset);
    return d.toISOString().slice(0, 10);
  }
}