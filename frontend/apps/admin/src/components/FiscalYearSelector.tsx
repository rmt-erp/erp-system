'use client';

import { CalendarRange, ChevronDown, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FiscalYearOption } from '../hooks/use-fiscal-year';

interface Props {
  years:         FiscalYearOption[];
  selectedFyId:  string | null;
  onChange:      (id: string) => void;
  loading?:      boolean;
  className?:    string;
}

export function FiscalYearSelector({ years, selectedFyId, onChange, loading, className }: Props) {
  const selected = years.find(y => y.id === selectedFyId);

  if (loading) {
    return (
      <div className={cn('flex items-center gap-2 h-9 px-3 rounded-xl border border-stone-200 bg-stone-50 animate-pulse', className)}>
        <div className="w-24 h-3 bg-stone-200 rounded-full" />
      </div>
    );
  }

  if (!years.length) return null;

  return (
    <div className={cn('relative flex items-center', className)}>
      <CalendarRange className="absolute left-2.5 w-3.5 h-3.5 text-stone-400 pointer-events-none z-10" />
      <select
        value={selectedFyId ?? ''}
        onChange={e => onChange(e.target.value)}
        className="appearance-none h-9 pl-8 pr-7 text-[12px] font-semibold rounded-xl border border-stone-200 bg-white hover:border-stone-300 focus:outline-none focus:border-blue-400 transition-colors cursor-pointer text-stone-700"
      >
        {years.map(fy => (
          <option key={fy.id} value={fy.id}>
            {fy.name}
            {fy.isActive  ? ' ✓' : ''}
            {fy.isClosed  ? ' 🔒' : ''}
          </option>
        ))}
      </select>
      <ChevronDown className="absolute right-2 w-3.5 h-3.5 text-stone-400 pointer-events-none" />

      {/* Active/closed badges next to selector */}
      {selected && (
        <span className={cn(
          'ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full border',
          selected.isActive  ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
          selected.isClosed  ? 'bg-amber-50 text-amber-700 border-amber-200' :
                               'bg-sky-50 text-sky-700 border-sky-200',
        )}>
          {selected.isActive ? 'Active' : selected.isClosed ? 'Closed' : 'Planned'}
        </span>
      )}
    </div>
  );
}