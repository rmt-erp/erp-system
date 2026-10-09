import {
  IsString, IsOptional, IsArray, IsIn, IsInt,
  IsDateString, IsBoolean, Min, Max, IsObject, IsUUID,
  IsNumber, ValidateNested, ArrayMinSize, ArrayUnique,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { PartialType } from '@nestjs/mapped-types';
import type {
  ItineraryDay, ItineraryReservation,
  ItineraryNoteList, ItineraryUntitledSection,
  ItineraryAgentOverride, ItineraryTourLeaderRoom,
} from '../entities/itinerary.entity';

// Nested DTO is required so class-validator/class-transformer don't strip
// the object's properties when a global ValidationPipe with
// transform/whitelist is in effect — without @ValidateNested + @Type here,
// each room object in the array isn't recognized as a known shape and gets
// reduced to an empty value on the way back out, even though @IsArray()
// alone lets it pass validation going in.
export class TourLeaderRoomDto implements ItineraryTourLeaderRoom {
  @IsString()
  roomTypeName: string;

  @IsNumber()
  @Min(1)
  capacity: number;

  @IsNumber()
  @Min(1)
  quantity: number;
}

export class CreateItineraryDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  destination?: string;

  @IsOptional()
  @IsUUID()
  fiscalYearId?: string;

  // ── CRM funnel links ─────────────────────────────────────────────────────────
  // Set by the "Link to CRM" picker (crm/quotations/components/PartyPicker,
  // shared) on this form, or automatically by createFromQuotation when the
  // itinerary is built from a quotation's "Build Itinerary" action.

  @IsOptional()
  @IsUUID()
  leadId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  quotationId?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsInt()
  @Min(1)
  numberOfDays: number;

  @IsInt()
  @Min(1)
  groupSize: number;

  @IsBoolean()
  hasGitFitPricing: boolean;

  @IsOptional()
  @IsIn(['git', 'fit', 'nett'])
  gitFitType?: 'git' | 'fit' | 'nett';

  @IsBoolean()
  hasAgentPricing: boolean;

  @IsOptional()
  @IsArray()
  selectedAgentIds?: string[];

  // ── Tour Leader ──────────────────────────────────────────────────────────────

  @IsOptional()
  @IsBoolean()
  hasTourLeader?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  tourLeaderCount?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TourLeaderRoomDto)
  tourLeaderRooms?: ItineraryTourLeaderRoom[];

  // ── Markup ─────────────────────────────────────────────────────────────────

  @IsOptional()
  @IsBoolean()
  hasMarkup?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  markupPercent?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  totalDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalNights?: number;

  @IsOptional()
  @IsIn(['draft', 'confirmed', 'cancelled'])
  status?: 'draft' | 'confirmed' | 'cancelled';

  @IsOptional()
  @IsArray()
  days?: ItineraryDay[];

  @IsOptional()
  @IsArray()
  reservations?: ItineraryReservation[];

  @IsOptional()
  @IsArray()
  noteLists?: ItineraryNoteList[];

  @IsOptional()
  @IsArray()
  untitledSections?: ItineraryUntitledSection[];

  @IsOptional()
  @IsObject()
  agentOverride?: ItineraryAgentOverride;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  createdBy?: string;
}

export class UpdateItineraryDto extends PartialType(CreateItineraryDto) {}

export class ItineraryQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['draft', 'confirmed', 'cancelled'])
  status?: string;

  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsUUID()
  fiscalYearId?: string;

  // Phase 4 — Agent 360 view filters itineraries linked via selectedAgentIds
  // (a jsonb array, see entities/itinerary.entity.ts). Cross-user by design:
  // an agent's book of business spans every rep who's ever quoted them, not
  // just the caller — see the ownership-bypass note in findAll() below.
  @IsOptional()
  @IsUUID()
  agentId?: string;

  // Used by the Lead form's itinerary picker so it only ever offers
  // itineraries that aren't already the record of truth for another
  // lead/customer — otherwise picking one just surfaces a 400 from
  // LeadsService#linkItinerary after the fact, which is confusing (the
  // user only sees it as a raw toast/console error with no indication of
  // which other itineraries are actually available). Accepts the usual
  // truthy query-string values ('true', '1') via class-transformer.
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  unlinked?: boolean;

  // Used by the Bookings module's itinerary picker (bookings/new page) so
  // it only ever offers itineraries that have been "Verified & Locked" by
  // an HOD — a booking must never be started from a draft/unverified
  // itinerary that could still change under it. Accepts the usual truthy
  // query-string values ('true', '1') via class-transformer, same as
  // `unlinked` above.
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  isLocked?: boolean;

  // Optional pagination (used by the "All itineraries" page's Load more). When
  // `limit` is omitted the endpoint returns EVERYTHING exactly as before, so
  // every other caller (pickers, Agent 360, dashboard…) is unaffected.
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

// ── Merge ────────────────────────────────────────────────────────────────────
// "Merge itineraries" — the office picks any two or more itineraries they
// have view access to (their own, or ones shared via a co-assigned agent —
// see ItineraryService#assertOwner) and combines them into one brand-new
// itinerary. The sources are left untouched; see
// ItineraryService#mergeItineraries for the merge rules.
export class MergeItinerariesDto {
  /** Ids of the itineraries to merge, in the order their days should appear. */
  @IsArray()
  @ArrayMinSize(2, { message: 'Select at least 2 itineraries to merge' })
  @ArrayUnique()
  @IsUUID('4', { each: true })
  itineraryIds: string[];

  /** Optional title for the merged itinerary; auto-generated when omitted. */
  @IsOptional()
  @IsString()
  title?: string;

  /** Optional destination for the merged itinerary; auto-generated when omitted. */
  @IsOptional()
  @IsString()
  destination?: string;
}

// Body for POST /itineraries/:id/duplicate — clones a single itinerary the
// caller has view access to into a brand-new draft. See
// ItineraryService#duplicateItinerary for exactly what is and isn't copied.
export class DuplicateItineraryDto {
  /** Optional title for the clone; defaults to "{source title} (Copy)" when omitted. */
  @IsOptional()
  @IsString()
  title?: string;
}