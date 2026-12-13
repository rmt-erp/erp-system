import {
  IsString,
  IsUUID,
  IsDateString,
  IsNumber,
  IsOptional,
  IsEmail,
  IsArray,
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  MaxLength,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ── Nested: a single costing breakdown line, matching the office's quote sheet ──
export class BookingCostingLineDto {
  @ApiProperty({ enum: ['hotel', 'transport', 'airline', 'guide', 'permit', 'activity', 'custom'] })
  @IsIn(['hotel', 'transport', 'airline', 'guide', 'permit', 'activity', 'custom'])
  category: 'hotel' | 'transport' | 'airline' | 'guide' | 'permit' | 'activity' | 'custom';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  dayNumber?: number | null;

  @ApiProperty()
  @IsString()
  label: string;

  @ApiProperty()
  @IsString()
  currency: string;

  @ApiProperty()
  @IsNumber()
  unitPrice: number;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiProperty()
  @IsNumber()
  total: number;
}

// ── Nested: the full costing summary computed on the "new costing breakdown"
// (quote sheet) screen, sent as-is so the booking's stored costing matches
// exactly what the office reviewed before creating the booking. ────────────
export class BookingCostingSummaryDto {
  @ApiProperty({ type: [BookingCostingLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingCostingLineDto)
  lines: BookingCostingLineDto[];

  @ApiPropertyOptional({ description: 'Total per currency, e.g. { USD: 1234.5 }' })
  @IsOptional()
  totalsByCurrency?: Record<string, number>;

  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  groupSize?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  generatedAt?: string;
}

// ── Nested: one pax's pre-night / post-night stay (block booking QT Generate) ─
export class BookingNightStayDto {
  @ApiPropertyOptional({ description: 'true when this pax stays the night' })
  @IsBoolean()
  @IsOptional()
  stay?: boolean;

  @ApiPropertyOptional({ description: 'Room number within that night (pax with the same number share the room)', minimum: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  roomNo?: number | null;

  @ApiPropertyOptional({ description: 'Room type UUID selected from inventory' })
  @IsUUID()
  @IsOptional()
  roomTypeId?: string | null;

  @ApiPropertyOptional({ description: 'Room type display name, sent alongside roomTypeId' })
  @IsString()
  @IsOptional()
  roomTypeName?: string | null;
}

// ── Nested: one pax's travel-document details ───────────────────────────────
export class BookingPaxDetailDto {
  @ApiPropertyOptional({ description: 'Client-generated id linking this pax to a room assignment' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiPropertyOptional({ description: 'Display label, e.g. "1", "2", "3"' })
  @IsString()
  @IsOptional()
  label?: string;

  @ApiProperty({ description: 'Full name exactly as printed on passport. Built from firstName + lastName when those are sent.' })
  @IsString()
  paxName: string;

  @ApiPropertyOptional({ description: 'First name as on the passport. Optional — bookings saved before the name was split only have paxName.' })
  @IsString()
  @MaxLength(150)
  @IsOptional()
  firstName?: string;

  @ApiPropertyOptional({ description: 'Last name as on the passport. Always stored in capital letters. Optional — see firstName.' })
  @IsString()
  @MaxLength(150)
  @IsOptional()
  lastName?: string;

  @ApiPropertyOptional({ description: "Traveller's own email — used as a send-to address for the itinerary PDF" })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ description: 'Room type UUID selected from inventory for this pax' })
  @IsUUID()
  @IsOptional()
  roomTypeId?: string;

  @ApiPropertyOptional({ description: 'Room type display name, sent alongside roomTypeId' })
  @IsString()
  @IsOptional()
  roomTypeName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  nationality?: string;

  @ApiPropertyOptional({ enum: ['male', 'female', 'other', ''] })
  @IsIn(['male', 'female', 'other', ''])
  @IsOptional()
  gender?: 'male' | 'female' | 'other' | '';

  @ApiPropertyOptional({ description: 'Date of birth, YYYY-MM-DD' })
  @IsString()
  @IsOptional()
  dob?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  passportNo?: string;

  @ApiPropertyOptional({ description: 'Passport expiry date, YYYY-MM-DD' })
  @IsString()
  @IsOptional()
  passportExpiry?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  dietaryRestriction?: string;

  @ApiPropertyOptional({ description: 'single | married | divorced | widowed' })
  @IsString()
  @IsOptional()
  maritalStatus?: string;

  @ApiPropertyOptional({ description: "This traveller's flight date, YYYY-MM-DD" })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  flightDate?: string | null;

  @ApiPropertyOptional({ description: "This traveller's flight time, HH:mm (24-hour)" })
  @IsString()
  @MaxLength(10)
  @IsOptional()
  flightTime?: string | null;

  @ApiPropertyOptional({ description: "This traveller's flight number, e.g. QR 647" })
  @IsString()
  @MaxLength(30)
  @IsOptional()
  flightNumber?: string | null;

  @ApiPropertyOptional({ description: "This traveller's DEPARTURE flight date, YYYY-MM-DD (flightDate/Time/Number are the arrival flight)" })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  departureFlightDate?: string | null;

  @ApiPropertyOptional({ description: "This traveller's DEPARTURE flight time, HH:mm (24-hour)" })
  @IsString()
  @MaxLength(10)
  @IsOptional()
  departureFlightTime?: string | null;

  @ApiPropertyOptional({ description: "This traveller's DEPARTURE flight number, e.g. QR 648" })
  @IsString()
  @MaxLength(30)
  @IsOptional()
  departureFlightNumber?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Keys of the itinerary airline items (domestic / international flights on the day accordion) this traveller is on. ' +
      'Chosen by the office per traveller — never auto-assigned. Absent / empty = no itinerary flight assigned.',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  @IsOptional()
  assignedFlights?: string[];

  @ApiPropertyOptional({ type: () => BookingNightStayDto, description: 'Pre-night stay (block booking)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => BookingNightStayDto)
  preNight?: BookingNightStayDto | null;

  @ApiPropertyOptional({ type: () => BookingNightStayDto, description: 'Post-night stay (block booking)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => BookingNightStayDto)
  postNight?: BookingNightStayDto | null;
}

// ── Nested: a room booked for the trip + which pax are sharing it ───────────
export class BookingRoomAssignmentDto {
  @ApiPropertyOptional({ description: 'Client-generated id for this room assignment' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiPropertyOptional({ description: 'Room type UUID selected from inventory' })
  @IsUUID()
  @IsOptional()
  roomTypeId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  roomTypeName?: string;

  @ApiPropertyOptional({ type: [String], description: 'Pax ids (BookingPaxDetailDto.id) sharing this room' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  paxIds?: string[];
}

export class CreateBookingFromItineraryDto {
  @ApiPropertyOptional({
    description:
      'Single itinerary UUID selected by the office. Deprecated in favour of itineraryIds — ' +
      'still accepted (and treated as a one-package itineraryIds) for older clients.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID()
  @IsOptional()
  itineraryId?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'One or more itinerary (costing package) UUIDs selected by the office, in the order they ' +
      'should appear in the combined booking — e.g. an "International Arrival Package", a ' +
      '"Cooking Course" and an "Annapurna Poonhill Trek" package booked together. Every id must ' +
      'reference an itinerary that has been Verified & Locked. Takes precedence over itineraryId ' +
      'when both are sent. Omit entirely (along with itineraryId) for a service-only booking — ' +
      'see customDays below.',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  itineraryIds?: string[];

  @ApiPropertyOptional({
    type: [Boolean],
    description:
      'Aligned index-for-index with itineraryIds. When true for a package (never meaningful for ' +
      'the first one), that package\'s own Day 1 is treated as the SAME calendar day as the ' +
      'previous package\'s last day (e.g. a 2N/3D package\'s arrival night starting the evening the ' +
      'previous package\'s last day already covers) instead of a fresh day after it — see ' +
      'BookingsService#createFromItineraryPackages / combineBookingItineraryDays. Omit (or leave ' +
      'every entry false) for plain day-by-day concatenation.',
  })
  @IsArray()
  @IsBoolean({ each: true })
  @IsOptional()
  overlapWithPrevious?: boolean[];

  @ApiPropertyOptional({
    type: [Number],
    description:
      'Day numbers to drop out of the combined itinerary(ies) before the booking is saved — e.g. ' +
      'the office deleted "Day 3" out of a 4-day combined preview on the New Booking page. These ' +
      'must be the ORIGINAL day numbers combineBookingItineraryDays would produce for this exact ' +
      'itineraryIds + overlapWithPrevious combination (i.e. the day numbers shown in the preview ' +
      'before any were deleted), not the renumbered ones shown afterwards — see ' +
      'BookingDayAccordion\'s onDeleteDay / bookings/new/page.tsx#handleDeleteItineraryDay for how ' +
      'the frontend tracks and sends these. Every remaining day is renumbered 1..N after the drop, ' +
      'the same renumbering ItineraryService#deleteDay applies to a single itinerary\'s own plan. ' +
      'Also accepted on PATCH /bookings/:id (booking Edit page) — there it is stored as-is onto ' +
      'Booking.deletedDayNumbers instead (itinerarySnapshot is never rewritten post-creation), so a ' +
      'day deleted during an edit stays gone across reloads. Always send the full current list on ' +
      'update, same as addedItems — it is a full replace, not a merge.',
  })
  @IsArray()
  @IsNumber({}, { each: true })
  @IsOptional()
  deletedDayNumbers?: number[];

  // ── Service-only booking (no source itinerary) ──────────────────────────
  // The reversed /bookings/new flow lets the office either "Select
  // Itinerary" (itineraryId/itineraryIds above) or "Add Service/Vendor" —
  // picking hotel/transport/guide/permit/activity/activity-supplier/airline
  // items directly via the same Add Item popup used on the itinerary Day
  // Accordion, with no itinerary behind them at all. When itineraryId(s)
  // are omitted, customDays is required instead; the two are mutually
  // exclusive (see BookingsService#createFromItinerary).
  //
  // Shaped exactly like ItineraryDay[] (dayNumber + activities[], same as
  // what DayAccordion's onUpdateDay already produces) so every downstream
  // consumer (costing calculation, PricingSheet, the day-by-day PDF) needs
  // no changes at all to handle either source — same convention as
  // `days?: ItineraryDay[]` on itinerary.dto.ts, left loosely typed since
  // day/activity shapes vary by item type.
  @ApiPropertyOptional({
    description:
      'Day-by-day items for a service-only booking (no itinerary) — same shape as an itinerary\'s ' +
      'days array. Required when itineraryId/itineraryIds are omitted.',
  })
  @IsArray()
  @IsOptional()
  // REQUIRED: with the global ValidationPipe's enableImplicitConversion, every object in an untyped `any[]` becomes an
  // empty array — every day of a service-only booking (and all its flights / hotels) was lost without this.
  @Type(() => Object)
  customDays?: any[];

  @ApiPropertyOptional({ description: 'Display title for a service-only booking, e.g. "Kathmandu Airport Transfer + City Guide". Defaults to "Service Booking" when omitted.' })
  @IsString()
  @IsOptional()
  bookingTitle?: string;

  @ApiPropertyOptional({ description: 'Destination for a service-only booking, if relevant.' })
  @IsString()
  @IsOptional()
  bookingDestination?: string;

  // ── Block booking ───────────────────────────────────────────────────────
  // Chosen on the first screen of /bookings/new. A "block" booking is a room
  // block held for an agent: no pax details, no costing, no invoices. Omit
  // all three fields for a normal booking (it defaults to 'standard').
  @ApiPropertyOptional({ enum: ['standard', 'block'], default: 'standard' })
  @IsIn(['standard', 'block'])
  @IsOptional()
  bookingType?: 'standard' | 'block';

  @ApiPropertyOptional({ description: 'Block bookings only — number of single rooms held', minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  blockSingleRooms?: number;

  @ApiPropertyOptional({ description: 'Block bookings only — number of double/twin rooms held', minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  blockDoubleTwinRooms?: number;

  @ApiPropertyOptional({ description: 'Block bookings only — number of rooms held for the tour leader(s)', minimum: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  blockTourLeaderRooms?: number;

  @ApiPropertyOptional({ description: 'Existing customer UUID, if known' })
  @IsUUID()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Customer full name (used in the PDF + email), if collected' })
  @IsString()
  @IsOptional()
  customerName?: string;

  @ApiPropertyOptional({ description: 'Customer email — where the itinerary PDF will be sent, if collected' })
  @IsEmail()
  @IsOptional()
  customerEmail?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  customerPhone?: string;

  // ── Agent / booking file ────────────────────────────────────────────────
  @ApiPropertyOptional({ description: 'Agent UUID selected from inventory' })
  @IsUUID()
  @IsOptional()
  agentId?: string;

  @ApiPropertyOptional({ description: 'Agent display name, sent alongside agentId' })
  @IsString()
  @IsOptional()
  agentName?: string;

  @ApiPropertyOptional({ description: 'Free-text office file/reference name for this booking' })
  @IsString()
  @IsOptional()
  bookingFileName?: string;

  @ApiProperty({ example: '2026-10-01' })
  @IsDateString()
  departureDate: string;

  @ApiProperty({ example: '2026-10-10' })
  @IsDateString()
  returnDate: string;

  @ApiPropertyOptional({ default: 2, minimum: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  adultsCount?: number = 2;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  childrenCount?: number = 0;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  infantsCount?: number = 0;

  // ── Pax size / pax details / room assignments ───────────────────────────
  @ApiPropertyOptional({ description: 'Total pax count, auto-filled from the itinerary group size', minimum: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  paxSize?: number;

  @ApiPropertyOptional({ type: [BookingPaxDetailDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingPaxDetailDto)
  @IsOptional()
  paxDetails?: BookingPaxDetailDto[];

  @ApiPropertyOptional({ type: [BookingRoomAssignmentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingRoomAssignmentDto)
  @IsOptional()
  roomAssignments?: BookingRoomAssignmentDto[];

  @ApiPropertyOptional({ default: 'USD' })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiPropertyOptional({
    type: BookingCostingSummaryDto,
    description:
      'The costing breakdown computed on the "new costing breakdown" (quote sheet) screen. ' +
      'When provided, it is stored as-is so the booking detail page matches exactly. ' +
      'If omitted, the backend falls back to its own itinerary-based calculation.',
  })
  @ValidateNested()
  @Type(() => BookingCostingSummaryDto)
  @IsOptional()
  costing?: BookingCostingSummaryDto;

  // ── Post-creation edits: items added on top of the original booking ─────
  // Sent only from the booking Edit page, when the office adds extra
  // hotel/transport/airline/guide/permit/activity/activity-supplier items
  // to a day after the booking already exists. Keyed by day number (string
  // keys — jsonb object keys are always strings), same per-type selection
  // arrays as an ItineraryDay, holding ONLY the newly added items — never
  // a rewrite of the original itinerarySnapshot day. Loosely typed (like
  // customDays above) since the per-item shape varies by type and is only
  // ever read back by the same frontend pricing engine that wrote it.
  @ApiPropertyOptional({
    description:
      'Items added to this booking after creation, keyed by day number. Same per-type selection ' +
      'array shape as an ItineraryDay, holding only the newly added items for that day.',
  })
  @IsOptional()
  addedItems?: Record<string, any>;

  /**
   * The costing breakdown as it stood the very first time this booking was
   * saved, before any post-creation edits. The frontend only ever reads
   * this back (to render the Original vs Updated comparison) — it does not
   * normally send it, since BookingsService#update captures it
   * automatically the first time a booking with added items is saved.
   * Accepted here too so a client can still set it explicitly if needed.
   */
  @ApiPropertyOptional({ type: BookingCostingSummaryDto })
  @ValidateNested()
  @Type(() => BookingCostingSummaryDto)
  @IsOptional()
  originalCosting?: BookingCostingSummaryDto;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;
}