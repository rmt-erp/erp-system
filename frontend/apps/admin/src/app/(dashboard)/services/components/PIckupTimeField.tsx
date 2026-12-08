'use client';

const pad = (n: number) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad(i));
const SELECT = 'h-9 rounded-md border border-stone-200 bg-white px-2 text-sm';

/** 24-hour pick-up time. `value` is "HH:mm", or '' when not set. */
export function PickupTimeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [hour = '', minute = ''] = value ? value.split(':') : [];
  return (
    <div className="mb-4 rounded-xl border border-stone-200 bg-white p-4">
      <p className="mb-2 text-sm font-medium text-stone-700">Pick-up time (24-hour)</p>
      <div className="flex items-center gap-2">
        <select aria-label="Pick-up hour" className={SELECT} value={hour}
          onChange={e => onChange(e.target.value ? `${e.target.value}:${minute || '00'}` : '')}>
          <option value="">Hour</option>
          {HOURS.map(h => <option key={h} value={h}>{h}</option>)}
        </select>
        <span className="text-stone-500">:</span>
        <select aria-label="Pick-up minute" className={SELECT} value={minute}
          onChange={e => onChange(e.target.value ? `${hour || '00'}:${e.target.value}` : '')}>
          <option value="">Min</option>
          {MINUTES.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        {value && (
          <button type="button" className="text-xs text-stone-500 underline" onClick={() => onChange('')}>Clear</button>
        )}
      </div>
    </div>
  );
}
