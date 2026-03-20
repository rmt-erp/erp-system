'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Plus, X, ChevronLeft, ChevronRight, AlertCircle, Save, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api/client';
import { vendorApi, fetchVendorCategories } from '@/lib/api/vendorApi';
import type { Vendor, VendorCategory } from '../../../types/vendor';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

// RoomInventory is a UI-layer type derived from vendor.roomTypeRates.
// It is NOT a separate DB table — it maps directly to the RoomTypeRate JSONB shape.
interface RoomInventory {
  roomType:        string;
  code:            string;
  totalRooms:      number;
  contractedRooms: number;
  bookedRooms:     number;
}

interface BlackoutDate {
  id:       string;
  vendorId: string;
  date:     string;
  reason:   string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function stripEmoji(name: string): string {
  return name.replace(/^\p{Emoji_Presentation}\s*/u, '').trim();
}

const ROOM_CODES: Record<string, string> = {
  Single: 'SGL', Double: 'DBL', Twin: 'TWN', Triple: 'TPL',
  Suite: 'SUT', Family: 'FAM', FOC: 'FOC', Deluxe: 'DLX', Standard: 'STD',
};
const codeFor = (name: string) => ROOM_CODES[name] ?? name.slice(0, 3).toUpperCase();

// ── JSONB sanitizers ──────────────────────────────────────────────────────────
// The frontend form stores rate sub-objects (nettPayable, fit, git) as
// Array instances with named properties instead of plain objects, e.g.:
//   let a = []; a['Single'] = 0; a['Double'] = 0;
// JSON.stringify drops all named array properties, so they serialize as []
// and PostgreSQL stores {}, leaving all values as 0.
//
// These helpers detect and fix that pattern on read so the table shows real values.

// Convert an Array-with-named-props OR a plain object into a plain object.
// Arrays with no named keys (truly empty) return {}.
function sanitizeObject(value: any): Record<string, any> {
  if (!value) return {};
  // Already a plain object
  if (!Array.isArray(value) && typeof value === 'object') return value;
  // Array instance with named string keys
  if (Array.isArray(value)) {
    const keys = Object.keys(value);
    if (!keys.length) return {};
    const obj: Record<string, any> = {};
    for (const k of keys) obj[k] = (value as any)[k];
    return obj;
  }
  return {};
}

// Sanitize a top-level roomTypeRates entry — converts the entry itself and
// its nested nettPayable/fit/git sub-objects from Array to plain object.
function sanitizeRateEntry(r: any): any {
  if (!r) return r;
  // Entry itself may be an Array-with-named-props
  const entry = Array.isArray(r) ? sanitizeObject(r) : { ...r };
  // Sanitize nested sub-objects
  if (entry.nettPayable !== undefined) entry.nettPayable = sanitizeObject(entry.nettPayable);
  if (entry.fit         !== undefined) entry.fit         = sanitizeObject(entry.fit);
  if (entry.git         !== undefined) entry.git         = sanitizeObject(entry.git);
  return entry;
}

// Convert vendor.roomTypeRates JSONB → RoomInventory[]
// Inventory counts (totalRooms / contractedRooms / bookedRooms) are stored
// at the top level of each rate entry by mergeRoomIntoRates() after the first
// save from this page. On first load they default to 0.
function ratesToRooms(rates: any[] | null | undefined): RoomInventory[] {
  if (!rates || !Array.isArray(rates)) return [];
  return rates.map(r => {
    const entry = sanitizeRateEntry(r);
    return {
      roomType:        entry.roomTypeName ?? '',
      code:            entry.code ?? codeFor(entry.roomTypeName ?? ''),
      totalRooms:      entry.totalRooms      ?? 0,
      contractedRooms: entry.contractedRooms ?? 0,
      bookedRooms:     entry.bookedRooms     ?? 0,
    };
  });
}

// Merge updated RoomInventory counts back into the existing roomTypeRates entry.
// Sanitizes the existing entry first so we never spread an Array-as-object.
// Preserves nettPayable/fit/git rate pricing data — only touches count fields.
function mergeRoomIntoRates(
  rates: any[] | null | undefined,
  room: RoomInventory,
): any[] {
  const existing = rates ?? [];
  const idx = existing.findIndex(
    (r: any) => (sanitizeRateEntry(r).roomTypeName ?? '') === room.roomType,
  );
  const base   = idx >= 0 ? sanitizeRateEntry(existing[idx]) : { roomTypeName: room.roomType };
  const updated = {
    ...base,
    code:            room.code,
    totalRooms:      room.totalRooms,
    contractedRooms: room.contractedRooms,
    bookedRooms:     room.bookedRooms,
  };
  if (idx >= 0) {
    return existing.map((r: any, i: number) => (i === idx ? updated : sanitizeRateEntry(r)));
  }
  return [...existing.map(sanitizeRateEntry), updated];
}

// Remove a room from roomTypeRates by roomType name
function removeRoomFromRates(
  rates: any[] | null | undefined,
  roomType: string,
): any[] {
  return (rates ?? []).filter((r: any) => r.roomTypeName !== roomType);
}

// ─────────────────────────────────────────────────────────────────────────────
// API helpers
// ─────────────────────────────────────────────────────────────────────────────
async function fetchHotelVendors(): Promise<Vendor[]> {
  const cats: VendorCategory[] = await fetchVendorCategories();
  const hotelCat = cats.find(c => stripEmoji(c.name) === 'Hotel / Lodge');
  if (!hotelCat) return [];
  return vendorApi.list({ categoryId: hotelCat.id });
}

// Patch just the roomTypeRates field on a vendor
async function patchRoomTypeRates(vendorId: string, roomTypeRates: any[]): Promise<Vendor> {
  const { data } = await apiClient.patch<Vendor>(`/vendors/${vendorId}`, { roomTypeRates });
  return data;
}

// Blackout dates still use their own lightweight endpoint
const blackoutApi = {
  list:   (vendorId: string)               => apiClient.get<BlackoutDate[]>('/hotel-inventory/blackouts', { params: { vendorId } }).then(r => r.data),
  add:    (vendorId: string, date: string) => apiClient.post<BlackoutDate>('/hotel-inventory/blackouts', { vendorId, date }).then(r => r.data),
  remove: (id: string)                     => apiClient.delete(`/hotel-inventory/blackouts/${id}`),
};

// ─────────────────────────────────────────────────────────────────────────────
// Occupancy bar
// ─────────────────────────────────────────────────────────────────────────────
function OccupancyBar({ pct }: { pct: number }) {
  const color = pct >= 90 ? 'bg-red-400' : pct >= 65 ? 'bg-amber-400' : 'bg-emerald-500';
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-14 h-1.5 bg-stone-100 rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full', color)} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className="text-xs text-stone-500 tabular-nums w-8">{pct}%</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Add Room Modal
// ─────────────────────────────────────────────────────────────────────────────
function AddRoomModal({ existingRoomTypes, onSave, onClose }: {
  existingRoomTypes: string[];
  onSave: (r: RoomInventory) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    roomType: '', code: '',
    totalRooms: '', contractedRooms: '', bookedRooms: '',
  });

  const conflict = existingRoomTypes.includes(form.roomType.trim());

  const submit = () => {
    if (!form.roomType.trim() || conflict) return;
    onSave({
      roomType:        form.roomType.trim(),
      code:            form.code.trim() || codeFor(form.roomType.trim()),
      totalRooms:      parseInt(form.totalRooms)      || 0,
      contractedRooms: parseInt(form.contractedRooms) || 0,
      bookedRooms:     parseInt(form.bookedRooms)     || 0,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-sm font-semibold text-stone-900">Add Room Type</h3>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-600">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3">
          {[
            { label: 'Room Type *', key: 'roomType' as const, ph: 'e.g. Single, Double…' },
            { label: 'Short Code',  key: 'code'     as const, ph: 'e.g. SGL (auto if blank)' },
          ].map(({ label, key, ph }) => (
            <div key={key}>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                {label}
              </label>
              <input
                value={form[key]}
                placeholder={ph}
                onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                onKeyDown={e => e.key === 'Enter' && submit()}
                className={cn(
                  'w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2',
                  key === 'roomType' && conflict
                    ? 'border-red-300 focus:ring-red-200'
                    : 'border-stone-200 focus:ring-stone-300',
                )}
              />
              {key === 'roomType' && conflict && (
                <p className="text-[10px] text-red-500 mt-1">This room type already exists.</p>
              )}
            </div>
          ))}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Total',      key: 'totalRooms'      as const },
              { label: 'Contracted', key: 'contractedRooms' as const },
              { label: 'Booked',     key: 'bookedRooms'     as const },
            ].map(({ label, key }) => (
              <div key={key}>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1">
                  {label}
                </label>
                <input
                  type="number" min={0} value={form[key]} placeholder="0"
                  onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                  className="w-full border border-stone-200 rounded-lg px-2 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-stone-300"
                />
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose}
            className="px-4 py-2 text-sm border border-stone-200 rounded-lg text-stone-600 hover:bg-stone-50">
            Cancel
          </button>
          <button onClick={submit} disabled={!form.roomType.trim() || conflict}
            className="px-4 py-2 text-sm bg-stone-900 text-white rounded-lg hover:bg-stone-700 disabled:opacity-40">
            Add Room
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Booking Calendar
// ─────────────────────────────────────────────────────────────────────────────
function BookingCalendar({ blackouts, onAdd, onRemove }: {
  blackouts: BlackoutDate[];
  onAdd: (date: string) => void;
  onRemove: (id: string) => void;
}) {
  const [current, setCurrent] = useState(new Date());
  const year        = current.getFullYear();
  const month       = current.getMonth();
  const firstDay    = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const blackoutSet = new Set(blackouts.map(b => b.date));
  const blackoutMap = new Map(blackouts.map(b => [b.date, b.id]));
  const monthLabel  = current.toLocaleString('default', { month: 'long', year: 'numeric' });

  const toggle = (day: number) => {
    const d = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const id = blackoutMap.get(d);
    if (id) onRemove(id); else onAdd(d);
  };

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="bg-white rounded-xl border border-stone-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-stone-800">
          Booking Calendar — {monthLabel}
        </h3>
        <div className="flex gap-1">
          <button onClick={() => setCurrent(new Date(year, month - 1))}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-500">
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => setCurrent(new Date(year, month + 1))}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-500">
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 mb-1">
        {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => (
          <div key={d} className="text-center text-[10px] font-bold text-stone-400 py-1">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((day, i) => {
          if (!day) return <div key={i} />;
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isBlack = blackoutSet.has(dateStr);
          const isToday = new Date().toISOString().slice(0, 10) === dateStr;
          return (
            <button key={i} onClick={() => toggle(day)}
              className={cn(
                'text-center text-xs py-1.5 rounded transition-colors font-medium leading-none',
                isBlack ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100' :
                isToday ? 'bg-stone-900 text-white' :
                          'text-stone-600 hover:bg-stone-100',
              )}>
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Info row helper
// ─────────────────────────────────────────────────────────────────────────────
function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-stone-50 last:border-0">
      <span className="text-sm text-stone-500">{label}</span>
      <span className="text-sm font-medium text-stone-800 text-right">{value}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────
export default function HotelInventoryPage() {
  const [hotels,      setHotels]      = useState<Vendor[]>([]);
  const [activeHotel, setActiveHotel] = useState<Vendor | null>(null);
  const [rooms,       setRooms]       = useState<RoomInventory[]>([]);
  const [blackouts,   setBlackouts]   = useState<BlackoutDate[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [saving,      setSaving]      = useState(false);
  const [dirty,       setDirty]       = useState(false);
  const [addRoomOpen, setAddRoomOpen] = useState(false);
  const [newBlackout, setNewBlackout] = useState('');

  // ── Load hotel vendors ───────────────────────────────────────────────────
  useEffect(() => {
    fetchHotelVendors()
      .then(h => {
        setHotels(h);
        if (h.length) setActiveHotel(h[0]);
      })
      .finally(() => setLoading(false));
  }, []);

  // ── When active hotel changes: derive rooms from roomTypeRates ───────────
  useEffect(() => {
    if (!activeHotel) return;
    setDirty(false);

    // Rooms come directly from the vendor's roomTypeRates JSONB field
    setRooms(ratesToRooms(activeHotel.roomTypeRates));

    // Blackouts still load from their own endpoint
    setBlackouts([]);
    blackoutApi.list(activeHotel.id)
      .then(setBlackouts)
      .catch(() => setBlackouts([])); // graceful if endpoint not yet built
  }, [activeHotel?.id]);

  // ── Save rooms back to vendor.roomTypeRates via PATCH /vendors/:id ───────
  const saveRooms = useCallback(async (updatedRooms: RoomInventory[]) => {
    if (!activeHotel) return;
    setSaving(true);
    try {
      // Merge updated counts into the existing roomTypeRates, preserving
      // all rate data (nettPayable, fit, git) that was set during vendor creation
      let rates = activeHotel.roomTypeRates ?? [];
      for (const room of updatedRooms) {
        rates = mergeRoomIntoRates(rates, room);
      }
      // Also remove any rates entries that were deleted from the table
      const roomTypes = new Set(updatedRooms.map(r => r.roomType));
      rates = rates.filter((r: any) => roomTypes.has(r.roomTypeName));

      const updated = await patchRoomTypeRates(activeHotel.id, rates);
      // Update the hotel in state so re-selecting doesn't reset
      setActiveHotel(updated);
      setHotels(prev => prev.map(h => h.id === updated.id ? updated : h));
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }, [activeHotel]);

  // ── Room mutations (local state + dirty flag; saved on "Save") ───────────
  const handleAddRoom = (room: RoomInventory) => {
    setRooms(prev => [...prev, room]);
    setDirty(true);
    setAddRoomOpen(false);
  };

  const handleDeleteRoom = (roomType: string) => {
    setRooms(prev => prev.filter(r => r.roomType !== roomType));
    setDirty(true);
  };

  const handleRoomChange = (
    roomType: string,
    key: 'totalRooms' | 'contractedRooms' | 'bookedRooms',
    val: number,
  ) => {
    setRooms(prev =>
      prev.map(r => r.roomType === roomType ? { ...r, [key]: val } : r),
    );
    setDirty(true);
  };

  // ── Blackout mutations ───────────────────────────────────────────────────
  const handleAddBlackout = async (date: string) => {
    if (!activeHotel || !date) return;
    if (blackouts.find(b => b.date === date)) return;
    try {
      const b = await blackoutApi.add(activeHotel.id, date);
      setBlackouts(prev => [...prev, b].sort((a, z) => a.date.localeCompare(z.date)));
    } catch {
      // If endpoint doesn't exist yet, store locally
      setBlackouts(prev =>
        [...prev, { id: date, vendorId: activeHotel.id, date, reason: null }]
          .sort((a, z) => a.date.localeCompare(z.date)),
      );
    }
  };

  const handleRemoveBlackout = async (id: string) => {
    try { await blackoutApi.remove(id); } catch { /* ignore */ }
    setBlackouts(prev => prev.filter(b => b.id !== id));
  };

  // ── Derived ──────────────────────────────────────────────────────────────
  const totalBooked      = rooms.reduce((s, r) => s + r.bookedRooms, 0);
  const totalContracted  = rooms.reduce((s, r) => s + r.contractedRooms, 0);
  const totalAvailable   = rooms.reduce((s, r) => s + Math.max(0, r.contractedRooms - r.bookedRooms), 0);
  const overallOccupancy = totalContracted > 0
    ? Math.round((totalBooked / totalContracted) * 100)
    : 0;

  const contractEndDate = activeHotel?.contractEnd ? new Date(activeHotel.contractEnd) : null;
  const contractDays    = contractEndDate
    ? Math.ceil((contractEndDate.getTime() - Date.now()) / 86400000)
    : null;
  const contractExpired = contractDays !== null && contractDays < 0;

  // ── Render ───────────────────────────────────────────────────────────────
  if (loading) return (
    <div className="flex items-center justify-center h-full text-stone-400 text-sm">Loading…</div>
  );

  if (!hotels.length) return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-stone-400">
      <AlertCircle className="w-10 h-10" />
      <p className="text-sm font-medium">No hotel vendors found.</p>
      <p className="text-xs">Add Hotel / Lodge vendors in Vendor Master first.</p>
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-[#f5f4f0]">

      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="px-8 pt-7 pb-0 flex-shrink-0">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-stone-900 tracking-tight">Hotel Inventory</h1>
            <p className="text-sm text-stone-400 mt-0.5 font-light">
              Section 3.3 · Room allocation, availability &amp; blackout dates
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {dirty && (
              <button
                onClick={() => saveRooms(rooms)}
                disabled={saving}
                className="flex items-center gap-1.5 text-sm px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium shadow-sm transition-colors disabled:opacity-60"
              >
                {saving
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>
                  : <><Save className="w-4 h-4" /> Save Changes</>
                }
              </button>
            )}
            <button
              onClick={() => setAddRoomOpen(true)}
              className="flex items-center gap-1.5 text-sm px-5 py-2 bg-stone-900 hover:bg-stone-700 text-white rounded-xl font-medium shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Room
            </button>
          </div>
        </div>

        {/* ── Hotel tabs ─────────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 flex-wrap">
          {hotels.map(h => {
            const active = activeHotel?.id === h.id;
            const statusRing =
              h.status === 'pending'  ? 'ring-1 ring-amber-300' :
              h.status === 'inactive' ? 'ring-1 ring-red-300 opacity-70' : '';
            return (
              <button key={h.id} onClick={() => {
                if (dirty) { if (!confirm('You have unsaved changes. Discard?')) return; }
                setActiveHotel(h);
              }}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-sm font-medium transition-all shadow-sm',
                  active
                    ? 'bg-stone-900 text-white border-stone-900'
                    : `bg-white text-stone-700 border-stone-200 hover:border-stone-400 ${statusRing}`,
                )}>
                <span className="text-base leading-none">🏨</span>
                <span>{h.name}</span>
                {h.starRating ? (
                  <span className={cn('text-xs leading-none', active ? 'text-amber-300' : 'text-amber-400')}>
                    {'★'.repeat(h.starRating)}
                  </span>
                ) : null}
                {h.status !== 'active' && (
                  <span className={cn(
                    'text-[9px] font-bold px-1.5 py-0.5 rounded-full leading-none',
                    h.status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-600',
                  )}>
                    {h.status.toUpperCase()}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Main content ──────────────────────────────────────────────────── */}
      {activeHotel && (
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="grid grid-cols-[1fr_288px] gap-5 items-start">

            {/* LEFT: Room table + calendar */}
            <div className="space-y-5">

              {/* Room Types & Capacity */}
              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-stone-100 flex items-start justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-stone-800">
                      Room Types &amp; Capacity — {activeHotel.name}
                    </h2>
                    <p className="text-xs text-stone-400 mt-0.5 font-light">
                      Contracted allotment vs total inventory · edit inline then save
                    </p>
                  </div>
                  {dirty && (
                    <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 border border-amber-200 px-2 py-1 rounded-full">
                      Unsaved changes
                    </span>
                  )}
                </div>

                <table className="w-full">
                  <thead>
                    <tr className="border-b border-stone-100">
                      {['Room Type','Total Rooms','Contracted','Booked','Available','Occupancy',''].map(h => (
                        <th key={h} className="text-left px-4 py-3 text-[10px] font-bold tracking-widest text-stone-400 uppercase first:px-6">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-10 text-center text-stone-400 text-sm">
                          No room types found. Click "Add Room" to add one.
                        </td>
                      </tr>
                    ) : rooms.map(room => {
                      const avail    = Math.max(0, room.contractedRooms - room.bookedRooms);
                      const occ      = room.contractedRooms > 0
                        ? Math.round((room.bookedRooms / room.contractedRooms) * 100)
                        : 0;
                      const availClr = avail === 0
                        ? 'text-red-500 font-bold'
                        : avail <= 2
                        ? 'text-amber-500 font-bold'
                        : 'text-emerald-600 font-bold';
                      return (
                        <tr key={room.roomType}
                          className="border-b border-stone-50 hover:bg-stone-50/60 group transition-colors">
                          <td className="px-6 py-4">
                            <p className="text-sm font-semibold text-stone-800">{room.roomType}</p>
                            <p className="text-[10px] font-mono text-stone-400 mt-0.5">{room.code}</p>
                          </td>
                          {(['totalRooms', 'contractedRooms', 'bookedRooms'] as const).map(key => (
                            <td key={key} className="px-4 py-4">
                              <input
                                type="number" min={0}
                                value={room[key] === 0 ? '' : room[key]}
                                placeholder="0"
                                onChange={e =>
                                  handleRoomChange(room.roomType, key, parseInt(e.target.value) || 0)
                                }
                                className="w-14 text-sm text-stone-700 font-medium bg-transparent text-center border-b border-transparent hover:border-stone-300 focus:border-stone-600 focus:outline-none transition-colors tabular-nums"
                              />
                            </td>
                          ))}
                          <td className="px-4 py-4">
                            <span className={cn('text-sm tabular-nums', availClr)}>{avail}</span>
                          </td>
                          <td className="px-4 py-4">
                            <OccupancyBar pct={occ} />
                          </td>
                          <td className="pr-4 py-4">
                            <button
                              onClick={() => handleDeleteRoom(room.roomType)}
                              className="opacity-0 group-hover:opacity-100 text-stone-300 hover:text-red-400 transition-all"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                  {rooms.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-stone-100 bg-stone-50/50">
                        <td className="px-6 py-3 text-[10px] font-bold text-stone-400 uppercase tracking-wider">Totals</td>
                        <td className="px-4 py-3 text-sm font-bold text-stone-600 tabular-nums">
                          {rooms.reduce((s, r) => s + r.totalRooms, 0)}
                        </td>
                        <td className="px-4 py-3 text-sm font-bold text-stone-600 tabular-nums">{totalContracted}</td>
                        <td className="px-4 py-3 text-sm font-bold text-stone-600 tabular-nums">{totalBooked}</td>
                        <td className="px-4 py-3 text-sm font-bold text-emerald-600 tabular-nums">{totalAvailable}</td>
                        <td className="px-4 py-3"><OccupancyBar pct={overallOccupancy} /></td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>

                <div className="px-6 py-3 border-t border-stone-50">
                  <button
                    onClick={() => setAddRoomOpen(true)}
                    className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-stone-700 font-medium transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Room Type
                  </button>
                </div>
              </div>

              {/* Booking Calendar */}
              <BookingCalendar
                blackouts={blackouts}
                onAdd={handleAddBlackout}
                onRemove={handleRemoveBlackout}
              />
            </div>

            {/* RIGHT: Hotel Info + Blackout Dates */}
            <div className="space-y-4">

              {/* Hotel Info */}
              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-5">
                <h3 className="text-sm font-semibold text-stone-800 mb-4">Hotel Info</h3>
                <InfoRow label="Star Rating" value={
                  activeHotel.starRating
                    ? <span className="text-amber-400 text-base leading-none">{'★'.repeat(activeHotel.starRating)}</span>
                    : '—'
                } />
                <InfoRow label="Check-in"     value={<span className="font-mono font-bold">14:00</span>} />
                <InfoRow label="Check-out"    value={<span className="font-mono font-bold">12:00</span>} />
                <InfoRow label="Cancellation" value="48 hrs before arrival" />
                <InfoRow label="Status" value={
                  <span className={cn(
                    'flex items-center gap-1 text-xs font-semibold',
                    activeHotel.status === 'active'  ? 'text-emerald-600' :
                    activeHotel.status === 'pending' ? 'text-amber-600'   : 'text-red-500',
                  )}>
                    ● {activeHotel.status.toUpperCase()}
                  </span>
                } />
                <InfoRow label="Vendor Code" value={<span className="font-mono text-xs">{activeHotel.code}</span>} />
                {activeHotel.city          && <InfoRow label="Region"  value={activeHotel.city} />}
                {activeHotel.contactPerson && <InfoRow label="Contact" value={activeHotel.contactPerson} />}
                {activeHotel.phone         && (
                  <InfoRow label="Phone" value={
                    <a href={`tel:${activeHotel.phone}`} className="hover:text-stone-900">{activeHotel.phone}</a>
                  } />
                )}
                {activeHotel.email         && (
                  <InfoRow label="Email" value={
                    <a href={`mailto:${activeHotel.email}`}
                      className="text-blue-600 hover:underline truncate max-w-[140px] block">
                      {activeHotel.email}
                    </a>
                  } />
                )}
                {activeHotel.partnerGroupName && (
                  <InfoRow label="Partner Group" value={
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-violet-100 text-violet-700 rounded-full">
                      {activeHotel.partnerGroupName}
                    </span>
                  } />
                )}
                {contractEndDate && (
                  <InfoRow label="Contract End" value={
                    <span className={
                      contractExpired ? 'text-red-600 font-semibold' :
                      contractDays! <= 30 ? 'text-amber-600 font-semibold' : ''
                    }>
                      {contractEndDate.toLocaleDateString('en-CA')}
                    </span>
                  } />
                )}
                {contractDays !== null && (contractExpired || contractDays <= 30) && (
                  <div className={cn(
                    'mt-2 text-[10px] font-semibold px-3 py-2 rounded-lg',
                    contractExpired
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200',
                  )}>
                    ⚠ {contractExpired
                      ? `Contract expired ${Math.abs(contractDays)} days ago`
                      : `Contract expires in ${contractDays} days`}
                  </div>
                )}
                {activeHotel.vatPan       && <InfoRow label="VAT/PAN"       value={<span className="font-mono text-xs">{activeHotel.vatPan}</span>} />}
                <InfoRow label="Currency"    value={activeHotel.currency || 'NPR'} />
                {activeHotel.paymentTerms  && <InfoRow label="Payment Terms" value={activeHotel.paymentTerms} />}

                {activeHotel.notes && (
                  <div className="mt-4 pt-3 border-t border-stone-100">
                    <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider mb-1">Internal Note</p>
                    <p className="text-xs text-stone-600 leading-relaxed">{activeHotel.notes}</p>
                  </div>
                )}
              </div>

              {/* Blackout Dates */}
              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-5">
                <h3 className="text-sm font-semibold text-stone-800 mb-4">Blackout Dates</h3>
                {blackouts.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {blackouts.map(b => (
                      <span key={b.id}
                        className="flex items-center gap-1 text-xs px-2.5 py-1 bg-red-50 border border-red-200 text-red-700 rounded-full font-medium">
                        {b.date}
                        <button onClick={() => handleRemoveBlackout(b.id)}
                          className="text-red-400 hover:text-red-700 ml-0.5 leading-none">×</button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-400 mb-4">
                    No blackout dates. Click calendar dates or add below.
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <input type="date" value={newBlackout}
                    onChange={e => setNewBlackout(e.target.value)}
                    className="flex-1 border border-stone-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-stone-300"
                  />
                  <button
                    onClick={() => { handleAddBlackout(newBlackout); setNewBlackout(''); }}
                    disabled={!newBlackout}
                    className="flex items-center gap-1 text-xs font-medium text-stone-600 border border-stone-200 rounded-lg px-3 py-1.5 hover:bg-stone-50 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Add Room Modal */}
      {addRoomOpen && activeHotel && (
        <AddRoomModal
          existingRoomTypes={rooms.map(r => r.roomType)}
          onSave={handleAddRoom}
          onClose={() => setAddRoomOpen(false)}
        />
      )}
    </div>
  );
}