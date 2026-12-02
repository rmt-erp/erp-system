"use client";

import React from "react";
import { User, Globe2, Cake, BookKey, CalendarClock, Utensils, BedDouble, Moon, Plane, PlaneLanding, PlaneTakeoff, Clock } from "lucide-react";
import type { BookingPaxDetail } from "@/lib/api/bookingApi";
import type { InventoryRoomTypeItem } from "@/lib/api/vendorApi";
import { nextFreePaxId } from "@/lib/booking-pax";
import {
  NIGHTS,
  staysNight,
  usedNightRooms,
  setNightStay,
  setNightRoomNo,
  setNightRoomType,
} from "@/lib/booking-night-stay";

const cardStyle: React.CSSProperties = {
  background: "#F8FAFC",
  border: "1px solid #E2E8F0",
  borderRadius: 12,
  padding: 16,
};

const fieldLabelStyle: React.CSSProperties = {
  fontSize: 10, fontWeight: 700, color: "#64748B", textTransform: "uppercase",
  letterSpacing: "0.04em", marginBottom: 5, display: "flex", alignItems: "center", gap: 5,
};

const inputStyle: React.CSSProperties = {
  width: "100%", height: 36, borderRadius: 8, border: "1px solid #E2E8F0",
  padding: "0 10px", fontSize: 12.5, color: "#0F172A", outline: "none",
  boxSizing: "border-box", background: "#fff",
};

const PAX_FLIGHT_HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const PAX_FLIGHT_MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

/** "HH:mm" → { hh, mm } ("" / "" when empty or not a valid 24h time). */
function splitPaxFlightTime(t?: string | null): { hh: string; mm: string } {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? "").trim());
  if (!m) return { hh: "", mm: "" };
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!(h >= 0 && h <= 23 && min >= 0 && min <= 59)) return { hh: "", mm: "" };
  return { hh: String(h).padStart(2, "0"), mm: String(min).padStart(2, "0") };
}

function Field({
  icon: Icon, label, children,
}: { icon: any; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={fieldLabelStyle}><Icon size={11} />{label}</label>
      {children}
    </div>
  );
}

interface PaxDetailsFormProps {
  paxList: BookingPaxDetail[];
  onChange: (paxList: BookingPaxDetail[]) => void;
  /**
   * Room label to show (read-only) for a given pax id, e.g. "Twin · shared with Pax 2".
   * Room assignment itself happens in the Room Sharing section below, not here —
   * a pax's room is usually shared with other pax, so editing it in isolation
   * per-pax was misleading. Pass null/undefined for "not assigned yet".
   */
  roomLabelForPax?: (paxId: string) => string | null | undefined;
  /**
   * Opt-in (block booking → QT Generate only). When given, every pax card ends with a Pre-night and a
   * Post-night block: tick whether the pax stays that night, pick the room type and the room number
   * (pax with the same room number share the room). Left out everywhere else, so those forms look and
   * behave exactly as before.
   */
  nightStays?: { roomTypes: InventoryRoomTypeItem[]; disabled?: boolean };
  /**
   * Opt-in. When given, whatever it returns is shown at the bottom of every pax card, full width (Additional booking
   * uses it for the pre-night / post-night stays of the pax). Left out everywhere else, so those forms look and behave
   * exactly as before.
   */
  renderPaxExtra?: (pax: BookingPaxDetail, index: number) => React.ReactNode;
  /**
   * Opt-in (Additional booking). Hides the Arrival / Departure flight rows of every pax card — used while only pre /
   * post nights are being added, where a flight makes no sense. Left out everywhere else, so nothing changes there.
   */
  hideFlights?: boolean;
  /** Opt-in (Additional booking). Hides the read-only "Room" row of every pax card — used while only transport is being added. */
  hideRoom?: boolean;
  /**
   * Opt-in (Additional booking: pre night, post night, transport). Hides Nationality, Gender, Date of Birth, Passport No.
   * and Passport Expiry Date of every pax card. The values are only hidden, never cleared, so whatever is saved on the
   * pax stays as it is. Left out everywhere else, so those forms look and behave exactly as before.
   */
  hideIdentity?: boolean;
  /** Opt-in (Additional booking). Hides the Dietary Restriction field of every pax card. The saved value is kept as it is. */
  hideDietary?: boolean;
}

/** Pre-night / post-night block at the bottom of a pax card. */
function NightStayFields({
  paxList, pax, roomTypes, disabled, onChange,
}: {
  paxList: BookingPaxDetail[];
  pax: BookingPaxDetail;
  roomTypes: InventoryRoomTypeItem[];
  disabled?: boolean;
  onChange: (next: BookingPaxDetail[]) => void;
}) {
  const labelOf = new Map(paxList.map((p) => [p.id, p.label] as const));

  return (
    <div style={{ gridColumn: "1 / -1", borderTop: "1px dashed #CBD5E1", paddingTop: 12, marginTop: 2 }}>
      <div style={{ ...fieldLabelStyle, marginBottom: 8 }}>
        <Moon size={11} />Pre-night &amp; post-night stay
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        {NIGHTS.map(({ key, label }) => {
          const stays = staysNight(pax, key);
          const cur = pax[key];
          const used = usedNightRooms(paxList, key, pax.id);
          // A pax can be in any of 1…N rooms (N = number of pax); numbers others already use show who is in them.
          const maxRoom = Math.max(paxList.length, 1, cur?.roomNo ?? 0, ...Array.from(used.keys()));
          const options = Array.from({ length: maxRoom }, (_, i) => i + 1);
          const roomType = roomTypes.find((rt) => rt.id === cur?.roomTypeId);
          const inRoom = cur?.roomNo
            ? paxList.filter((p) => p.id !== pax.id && staysNight(p, key) && p[key]?.roomNo === cur.roomNo).length + 1
            : 0;
          const over = !!roomType?.capacity && inRoom > roomType.capacity;

          return (
            <div
              key={key}
              style={{
                border: `1px solid ${stays ? "#BFDBFE" : "#E2E8F0"}`,
                background: stays ? "#EFF6FF" : "#fff",
                borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 8,
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 700, color: "#0F172A", cursor: disabled ? "default" : "pointer" }}>
                <input
                  type="checkbox"
                  checked={stays}
                  disabled={disabled}
                  onChange={(e) => onChange(setNightStay(paxList, pax.id, key, e.target.checked))}
                />
                Stays {label.toLowerCase()}
              </label>

              {stays && (
                <>
                  <div>
                    <label style={{ ...fieldLabelStyle, marginBottom: 4 }}>Room type</label>
                    <select
                      style={inputStyle}
                      value={cur?.roomTypeId ?? ""}
                      disabled={disabled}
                      onChange={(e) =>
                        onChange(setNightRoomType(paxList, pax.id, key, roomTypes.find((rt) => rt.id === e.target.value) ?? null))
                      }
                    >
                      <option value="">Select room type…</option>
                      {roomTypes.map((rt) => (
                        <option key={rt.id} value={rt.id}>
                          {rt.name}{rt.capacity ? ` (up to ${rt.capacity} pax)` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ ...fieldLabelStyle, marginBottom: 4 }}>Room no. (same number = shared room)</label>
                    <select
                      style={inputStyle}
                      value={cur?.roomNo ?? ""}
                      disabled={disabled}
                      onChange={(e) => onChange(setNightRoomNo(paxList, pax.id, key, Number(e.target.value)))}
                    >
                      {options.map((n) => {
                        const room = used.get(n);
                        const mates = paxList
                          .filter((p) => p.id !== pax.id && staysNight(p, key) && p[key]?.roomNo === n)
                          .map((p) => labelOf.get(p.id) ?? p.id);
                        return (
                          <option key={n} value={n}>
                            Room {n}{room?.roomTypeName ? ` · ${room.roomTypeName}` : ""}{mates.length ? ` · with Pax ${mates.join(", ")}` : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  {over && (
                    <div style={{ fontSize: 11, color: "#B91C1C" }}>
                      {inRoom} pax in this room, but {roomType?.name} only holds {roomType?.capacity}.
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Renders one details form per pax. The number of forms is fixed by
 * paxList's length (driven by the itinerary's pax size) — this component
 * only edits the personal-details fields of each pax, it doesn't add/remove
 * pax entries and it doesn't assign rooms (see RoomAssignmentSection, since
 * a room is normally shared across several pax rather than owned by one).
 */
export function PaxDetailsForm({ paxList, onChange, roomLabelForPax, nightStays, renderPaxExtra, hideFlights, hideRoom, hideIdentity, hideDietary }: PaxDetailsFormProps) {
  function updatePax(index: number, patch: Partial<BookingPaxDetail>) {
    const next = paxList.slice();
    next[index] = { ...next[index], ...patch };
    onChange(next);
  }

  if (!paxList.length) {
    return (
      <div style={{ fontSize: 12, color: "#94A3B8", textAlign: "center", padding: "12px 0" }}>
        Pax size is not set yet — select a departure date or check the itinerary group size.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {paxList.map((pax, i) => (
        <div key={pax.id} style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div style={{
              width: 24, height: 24, borderRadius: 7, background: "#EFF6FF", color: "#1D4ED8",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 11, fontWeight: 800, flexShrink: 0,
            }}>
              {pax.label}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
              {pax.label} Pax
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            <div style={{ gridColumn: "1 / -1" }}>
              <Field icon={User} label="Pax Name (as per passport) *">
                <input
                  style={inputStyle}
                  value={pax.paxName}
                  onChange={(e) => updatePax(i, { paxName: e.target.value })}
                  placeholder="Full name as printed on passport"
                />
              </Field>
            </div>

            {!hideIdentity && (
              <>
                <Field icon={Globe2} label="Nationality">
                  <input
                    style={inputStyle}
                    value={pax.nationality ?? ""}
                    onChange={(e) => updatePax(i, { nationality: e.target.value })}
                    placeholder="e.g. Nepali"
                  />
                </Field>

                <Field icon={User} label="Gender">
                  <select
                    style={inputStyle}
                    value={pax.gender ?? ""}
                    onChange={(e) => updatePax(i, { gender: e.target.value as BookingPaxDetail["gender"] })}
                  >
                    <option value="">Select…</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </Field>

                <Field icon={Cake} label="Date of Birth">
                  <input
                    type="date"
                    style={inputStyle}
                    value={pax.dob ?? ""}
                    onChange={(e) => updatePax(i, { dob: e.target.value })}
                  />
                </Field>

                <Field icon={BookKey} label="Passport No.">
                  <input
                    style={inputStyle}
                    value={pax.passportNo ?? ""}
                    onChange={(e) => updatePax(i, { passportNo: e.target.value })}
                    placeholder="Passport number"
                  />
                </Field>

                <Field icon={CalendarClock} label="Passport Expiry Date">
                  <input
                    type="date"
                    style={inputStyle}
                    value={pax.passportExpiry ?? ""}
                    onChange={(e) => updatePax(i, { passportExpiry: e.target.value })}
                  />
                </Field>
              </>
            )}

            {/* Flight details — one row for the ARRIVAL flight and one for the DEPARTURE flight, each with a date,
                a 24-hour time (hour + minute picked separately) and a flight number. The arrival flight is kept in
                the original flight* fields, the departure flight in the departureFlight* fields. */}
            {!hideFlights && (
              [
                {
                  kind: "Arrival",
                  DateIcon: PlaneLanding,
                  dateKey: "flightDate",
                  timeKey: "flightTime",
                  numberKey: "flightNumber",
                  placeholder: "e.g. QR 647",
                },
                {
                  kind: "Departure",
                  DateIcon: PlaneTakeoff,
                  dateKey: "departureFlightDate",
                  timeKey: "departureFlightTime",
                  numberKey: "departureFlightNumber",
                  placeholder: "e.g. QR 648",
                },
              ] as const
            ).map(({ kind, DateIcon, dateKey, timeKey, numberKey, placeholder }) => (
              <div key={kind} style={{ gridColumn: "1 / -1" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                  <Field icon={DateIcon} label={`${kind} Flight Date`}>
                    <input
                      type="date"
                      style={inputStyle}
                      value={pax[dateKey] ?? ""}
                      onChange={(e) => updatePax(i, { [dateKey]: e.target.value || null } as Partial<BookingPaxDetail>)}
                    />
                  </Field>

                  <Field icon={Clock} label={`${kind} Flight Time (24h)`}>
                    {(() => {
                      const { hh, mm } = splitPaxFlightTime(pax[timeKey]);
                      // Picking one part while the other is empty fills it with "00";
                      // choosing the blank option on either clears the time.
                      const setHour = (v: string) => updatePax(i, { [timeKey]: v ? `${v}:${mm || "00"}` : null } as Partial<BookingPaxDetail>);
                      const setMinute = (v: string) => updatePax(i, { [timeKey]: v ? `${hh || "00"}:${v}` : null } as Partial<BookingPaxDetail>);
                      return (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <select
                            aria-label={`${kind} flight time hour`}
                            style={{ ...inputStyle, cursor: "pointer" }}
                            value={hh}
                            onChange={(e) => setHour(e.target.value)}
                          >
                            <option value="">HH</option>
                            {PAX_FLIGHT_HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
                          </select>
                          <span style={{ fontWeight: 700, color: "#64748B" }}>:</span>
                          <select
                            aria-label={`${kind} flight time minute`}
                            style={{ ...inputStyle, cursor: "pointer" }}
                            value={mm}
                            onChange={(e) => setMinute(e.target.value)}
                          >
                            <option value="">MM</option>
                            {PAX_FLIGHT_MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
                          </select>
                        </div>
                      );
                    })()}
                  </Field>

                  <Field icon={Plane} label={`${kind} Flight Number`}>
                    <input
                      style={inputStyle}
                      value={pax[numberKey] ?? ""}
                      maxLength={30}
                      onChange={(e) => updatePax(i, { [numberKey]: e.target.value.toUpperCase() || null } as Partial<BookingPaxDetail>)}
                      placeholder={placeholder}
                    />
                  </Field>
                </div>
              </div>
            ))}

            {!hideRoom && (
            <div style={{ gridColumn: "1 / -1" }}>
              <Field icon={BedDouble} label="Room">
                {(() => {
                  const label = roomLabelForPax?.(pax.id);
                  return (
                    <div
                      style={{
                        ...inputStyle,
                        display: "flex", alignItems: "center",
                        color: label ? "#0F172A" : "#94A3B8",
                        fontStyle: label ? "normal" : "italic",
                        background: "#F8FAFC",
                      }}
                    >
                      {label ?? "Not assigned yet — set in Room Sharing below"}
                    </div>
                  );
                })()}
              </Field>
            </div>
            )}

            {!hideDietary && (
            <div style={{ gridColumn: "1 / -1" }}>
              <Field icon={Utensils} label="Dietary Restriction">
                <input
                  style={inputStyle}
                  value={pax.dietaryRestriction ?? ""}
                  onChange={(e) => updatePax(i, { dietaryRestriction: e.target.value })}
                  placeholder="e.g. Vegetarian, no nuts, halal…"
                />
              </Field>
            </div>
            )}

            {nightStays && (
              <NightStayFields
                paxList={paxList}
                pax={pax}
                roomTypes={nightStays.roomTypes}
                disabled={nightStays.disabled}
                onChange={onChange}
              />
            )}

            {renderPaxExtra && (() => {
              const extra = renderPaxExtra(pax, i);
              return extra ? <div style={{ gridColumn: "1 / -1" }}>{extra}</div> : null;
            })()}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Builds a fresh pax list of the given size, labelling pax 1, 2, 3, … */
export function buildEmptyPaxList(size: number): BookingPaxDetail[] {
  const list: BookingPaxDetail[] = [];
  for (let i = 0; i < size; i++) {
    list.push({
      id: `pax-${i + 1}`,
      label: String(i + 1),
      paxName: "",
      email: null,
      nationality: null,
      gender: "",
      dob: null,
      passportNo: null,
      passportExpiry: null,
      dietaryRestriction: null,
      roomTypeId: null,
      roomTypeName: null,
    });
  }
  return list;
}

/**
 * Resizes an existing pax list to a new size, preserving already-entered data
 * for pax that still exist and adding/removing forms at the tail as needed.
 */
export function resizePaxList(current: BookingPaxDetail[], size: number): BookingPaxDetail[] {
  if (size === current.length) return current;
  if (size < current.length) return current.slice(0, size);
  const grown = current.slice();
  for (let i = current.length; i < size; i++) {
    grown.push({
      // Unique even after a pax from the middle of the list was removed
      // (ids are not always pax-1..pax-N any more).
      id: nextFreePaxId(grown.map((x) => x.id), i + 1),
      label: String(i + 1),
      paxName: "",
      email: null,
      nationality: null,
      gender: "",
      dob: null,
      passportNo: null,
      passportExpiry: null,
      dietaryRestriction: null,
      roomTypeId: null,
      roomTypeName: null,
    });
  }
  return grown;
}