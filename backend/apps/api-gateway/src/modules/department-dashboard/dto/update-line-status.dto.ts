import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * The only statuses a single dashboard row can be set to. 'issued' is for flights (ticket issued) — the Itinerary
 * table's Flight "Booking Status" dropdown offers it, so it has to be accepted here too.
 */
export const DASHBOARD_LINE_STATUSES = ['confirmed', 'cancelled', 'not_available', 'wait_listed', 'issued'] as const;
export type DashboardLineStatus = (typeof DASHBOARD_LINE_STATUSES)[number];

/**
 * Body for PATCH /department-dashboard/bookings/:bookingId/line-status — the
 * inline "Status" dropdown on ONE row of the department dashboard table.
 */
export class UpdateLineStatusDto {
  /** `<DEPT_CODE>:<dayNumber>:<index>` — as returned on every dashboard row. */
  @ApiProperty({ example: 'HOTEL:2:0' })
  @IsString()
  @MaxLength(100)
  @Matches(/^[A-Z_]+:\d+:\d+$/, { message: 'lineKey must look like HOTEL:2:0' })
  lineKey: string;

  @ApiProperty({ enum: DASHBOARD_LINE_STATUSES })
  @IsIn(DASHBOARD_LINE_STATUSES as unknown as string[])
  status: DashboardLineStatus;
}