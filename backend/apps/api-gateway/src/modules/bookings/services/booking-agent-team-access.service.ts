import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Booking } from '../entities/booking.entity';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Agent sales-team access to a booking.
 *
 * When user A creates a booking for an agent (e.g. "Atravel"), every other sales member of that same agent
 * is treated exactly like the creator: they may edit the booking, confirm it, amend it once it is locked,
 * and decide a block booking's departure. This service answers one question — "is this user on the sales
 * team of the booking's agent?" — and nothing else. Locks (confirmed bookings) and the Operation / department
 * rules are NOT affected: callers only use it to widen the old "creator only" check.
 *
 * "On the agent's sales team" means the same thing the bookings list already uses to decide who can SEE a booking
 * (BookingsService#scopeListToMine), so anyone who sees a booking through its agent can now also work on it:
 *   • the user is a listed sales person of the agent (Inventory → Agents → "Sales Persons"). Those rows are not
 *     linked to login accounts by id, only by email (case / whitespace-insensitive), or
 *   • the user has themselves created a booking for that same agent.
 *
 * Mirrored on the front end by the `isAgentTeamMember` flag that the booking list / detail endpoints attach
 * (see BookingsService#attachAgentTeamFlag) and that hooks/use-can-edit-booking.ts reads — keep them in step.
 */
@Injectable()
export class BookingAgentTeamAccessService {
  private readonly logger = new Logger(BookingAgentTeamAccessService.name);

  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
  ) {}

  /**
   * Every agent id the user belongs to (see the class comment). Empty when the user has no id, or on any lookup
   * failure — a failed lookup must only ever mean "no extra rights", never an error that breaks the page.
   */
  async agentIdsForUser(user?: RequestUser | null): Promise<Set<string>> {
    if (!user?.id) return new Set();
    try {
      const email = user.email?.trim() ?? '';
      const rows: Array<{ agent_id: string | null }> = await this.bookingRepo.query(
        `SELECT ta.id AS agent_id
           FROM inventory_schema.agents ta
           JOIN inventory_schema.sales_persons tsp
             ON (CAST(tsp.id AS text) = ANY(ta.sales_person_ids) OR tsp.id = ta.sales_person_id)
          WHERE $1 <> ''
            AND LOWER(TRIM(tsp.email)) = LOWER($1)
            AND ta.deleted_at IS NULL AND tsp.deleted_at IS NULL
         UNION
         SELECT mine.agent_id AS agent_id
           FROM booking_schema.bookings mine
          WHERE mine.created_by = CAST($2 AS uuid)
            AND mine.agent_id IS NOT NULL
            AND mine.deleted_at IS NULL`,
        [email, user.id],
      );
      return new Set(rows.map((r) => r.agent_id).filter((id): id is string => !!id));
    } catch (err: any) {
      this.logger.warn(`Agent team lookup failed for user ${user.id}: ${err?.message ?? err}`);
      return new Set();
    }
  }

  /** Is this user on the sales team of the booking's agent? (A booking with no agent has no team.) */
  async isTeamMember(booking: Pick<Booking, 'agentId'>, user?: RequestUser | null): Promise<boolean> {
    if (!booking.agentId) return false;
    return (await this.agentIdsForUser(user)).has(booking.agentId);
  }
}