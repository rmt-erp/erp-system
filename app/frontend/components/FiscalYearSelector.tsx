'use client';

import { CalendarRange, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FiscalYearOption } from '../hooks/use-fiscal-year';

interface Props {
  years:        FiscalYearOption[];
  selectedFyId: string | null;
  onChange:     (id: string) => void;
  loading?:     boolean;
  className?:   string;
}

export function FiscalYearSelector({ years, selectedFyId, onChange, loading, className }: Props) {
  if (loading) {
    return (
      <div className={cn(
        'flex items-center gap-2 h-8 px-3 rounded-lg border border-border bg-muted/50 animate-pulse min-w-[130px]',
        className
      )}>
        <CalendarRange className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <div className="w-20 h-2.5 bg-muted rounded-full" />
      </div>
    );
  }

  if (!years.length) return null;

  const selected = years.find(y => y.id === selectedFyId);

  const badge = selected?.isActive
    ? { label: 'Active', cls: 'bg-emerald-100 text-emerald-700 border-emerald-300' }
    : selected?.isClosed
    ? { label: 'Closed', cls: 'bg-amber-100 text-amber-700 border-amber-300' }
    : selected
    ? { label: 'Planned', cls: 'bg-sky-100 text-sky-700 border-sky-300' }
    : null;

  return (
    <div className={cn('flex items-center gap-1.5 flex-shrink-0', className)}>
      <div className="relative flex items-center">
        <CalendarRange className="absolute left-2.5 w-3.5 h-3.5 text-muted-foreground pointer-events-none z-10 shrink-0" />

        <select
          value={selectedFyId ?? ''}
          onChange={e => onChange(e.target.value)}
          className={cn(
            'appearance-none h-8 pl-8 pr-7 rounded-lg border cursor-pointer',
            'text-[12px] font-semibold',
            'bg-background text-foreground border-border',
            'hover:border-ring focus:outline-none focus:ring-1 focus:ring-ring',
            'transition-colors min-w-[130px]',
          )}
        >
          {!selectedFyId && (
            <option value="" disabled>Select year…</option>
          )}
          {years.map(fy => (
            <option key={fy.id} value={fy.id}>
              {fy.name}{fy.isActive ? ' ✓' : ''}{fy.isClosed ? ' 🔒' : ''}
            </option>
          ))}
        </select>

        <ChevronDown className="absolute right-2 w-3.5 h-3.5 text-muted-foreground pointer-events-none shrink-0" />
      </div>

      {badge && (
        <span className={cn(
          'hidden lg:inline-flex text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap',
          badge.cls,
        )}>
          {badge.label}
        </span>
      )}
    </div>
  );
}