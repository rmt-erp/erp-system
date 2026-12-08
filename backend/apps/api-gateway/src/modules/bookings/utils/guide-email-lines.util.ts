import type { Booking } from '../entities/booking.entity';
import { SupplierBookingStatusValue, SupplierType, type BookingSupplierStatus } from '../entities/booking-supplier-status.entity';
import type { GuideStaffMember } from '../../inventory/entities/inventory.entity';
import { addDaysIso, dayDateOffset, toIsoDate } from './vendor-email-lines.util';

/**
 * Works out, for ONE guide / staff member, the itinerary days they are assigned to on a booking —
 * and only those days. Used by BookingGuideEmailService so the email to a guide never carries the
 * rest of the itinerary.
 *
 * A guide is "assigned" the same way the Itinerary table decides it: the Nth guide slot of a day is
 * paired with the Nth guide supplier-status row of that day, and the row's supplierName is the
 * person chosen (it is seeded with the guide SERVICE name, which does not count as a choice).
 */

export interface GuideDayEntry {
  dayNumber: number;
  /** yyyy-MM-dd, or null when the booking has no departure date. */
  date: string | null;
  /** Day title plus any custom activity titles — what the Itinerary table shows in "Program / Activity of the Day". */
  program: string;
  /** Activities booked for the day, e.g. "Rafting (Upper Seti)". */
  activities: string[];
  /** Activity suppliers booked for the day, e.g. "Himalayan Rafters – Rafting". */
  suppliers: string[];
  /** The role this guide holds on that day. */
  roleName: string | null;
  serviceName: string | null;
  itineraryTitle: string | null;
}

export interface GuideAssignment {
  staff: GuideStaffMember;
  days: GuideDayEntry[];
}

export const normGuideName = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

const dayPackageTitle = (d: any): string | null => d?.packageTitle ?? null;

export function collectGuideAssignments(
  booking: Booking,
  statusRows: BookingSupplierStatus[],
  staff: GuideStaffMember[],
): GuideAssignment[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  const departure = toIsoDate(booking.departureDate);
  const distinctPackages = new Set(
    days.map((d) => d?.packageItineraryId ?? d?._packageItineraryId ?? null).filter((x): x is string => !!x),
  );
  const isMulti = distinctPackages.size > 1;

  const guideRows = statusRows.filter((r) => r.supplierType === SupplierType.GUIDE);
  const byId = new Map<string, GuideAssignment>();

  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    const rowsForDay = guideRows.filter((r) => r.dayNumber === dayNumber);
    const custom: string[] = (day?.activities ?? [])
      .filter((a: any) => a?.type === 'custom')
      .map((a: any) => a?.title)
      .filter(Boolean);
    const program = [day?.title || `Day ${dayNumber}`, ...custom].filter(Boolean).join(' — ');
    const activities: string[] = (day?.activitySelections ?? [])
      .map((a: any) => [a?.activityName, a?.productName ? `(${a.productName})` : ''].filter(Boolean).join(' '))
      .filter(Boolean);
    const suppliers: string[] = (day?.activitySupplierSelections ?? [])
      .map((s: any) => [s?.vendorName, s?.activityName].filter(Boolean).join(' – '))
      .filter(Boolean);

    (day?.guideSelections ?? []).forEach((g: any, i: number) => {
      const row = rowsForDay[i];
      if (!row || row.status === SupplierBookingStatusValue.CANCELLED) return;
      const saved = (row.supplierName ?? '').trim();
      if (!saved || normGuideName(saved) === normGuideName(g?.serviceName)) return;
      const member = staff.find((s) => normGuideName(s.guideName) === normGuideName(saved));
      if (!member) return;

      if (!byId.has(member.id)) byId.set(member.id, { staff: member, days: [] });
      byId.get(member.id)!.days.push({
        dayNumber,
        date: departure ? addDaysIso(departure, dayDateOffset(day, dayNumber)) : null,
        program,
        activities,
        suppliers,
        roleName: g?.roleName ?? member.roleName ?? null,
        serviceName: g?.serviceName ?? null,
        itineraryTitle: isMulti ? dayPackageTitle(day) : null,
      });
    });
  });

  return [...byId.values()].sort((a, b) => a.staff.guideName.localeCompare(b.staff.guideName));
}