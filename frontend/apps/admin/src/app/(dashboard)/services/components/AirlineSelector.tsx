'use client';

import { useState, useEffect } from 'react';
import { Search, Plane, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { serviceInventoryApi } from '@/lib/api/serviceApi';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AirlineOption {
  id:   string;
  name: string;
  code?: string | null;
  iata?: string | null;
}

interface AirlineSelectorProps {
  selected:  string;   // airline name string
  onSelect:  (name: string) => void;
}

// ── Fallback list ─────────────────────────────────────────────────────────────
// Used if the API endpoint for airlines doesn't exist yet.
const FALLBACK_AIRLINES: AirlineOption[] = [
  { id: '1',  name: 'Nepal Airlines',          iata: 'RA'  },
  { id: '2',  name: 'Buddha Air',              iata: 'U4'  },
  { id: '3',  name: 'Yeti Airlines',           iata: 'YT'  },
  { id: '4',  name: 'Shree Airlines',          iata: 'N9'  },
  { id: '5',  name: 'Air India',               iata: 'AI'  },
  { id: '6',  name: 'IndiGo',                  iata: '6E'  },
  { id: '7',  name: 'Qatar Airways',           iata: 'QR'  },
  { id: '8',  name: 'Emirates',                iata: 'EK'  },
  { id: '9',  name: 'Turkish Airlines',        iata: 'TK'  },
  { id: '10', name: 'Etihad Airways',          iata: 'EY'  },
  { id: '11', name: 'Singapore Airlines',      iata: 'SQ'  },
  { id: '12', name: 'Cathay Pacific',          iata: 'CX'  },
  { id: '13', name: 'China Southern Airlines', iata: 'CZ'  },
  { id: '14', name: 'Korean Air',              iata: 'KE'  },
  { id: '15', name: 'Thai Airways',            iata: 'TG'  },
];

// ── Component ─────────────────────────────────────────────────────────────────

export function AirlineSelector({ selected, onSelect }: AirlineSelectorProps) {
  const [airlines,  setAirlines]  = useState<AirlineOption[]>(FALLBACK_AIRLINES);
  const [search,    setSearch]    = useState('');
  const [customVal, setCustomVal] = useState('');
  const [showCustom, setShowCustom] = useState(false);

  // Try to load airlines from inventory if endpoint exists
  useEffect(() => {
    (serviceInventoryApi as any).getAirlines?.()
      .then((data: AirlineOption[]) => {
        if (data?.length) setAirlines(data);
      })
      .catch(() => { /* use fallback */ });
  }, []);

  const filtered = airlines.filter(a =>
    a.name.toLowerCase().includes(search.toLowerCase()) ||
    (a.iata ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-stone-900 mb-1">Select Airline</h2>
        <p className="text-sm text-stone-500 mb-4">
          Choose the airline this service is for.
        </p>

        {/* Search */}
        <div className="relative mb-3">
          <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-stone-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search airline…"
            className="w-full h-9 pl-9 pr-3 text-sm border border-stone-200 rounded-xl bg-stone-50 focus:outline-none focus:ring-2 focus:ring-violet-300/40 focus:border-violet-400"
          />
        </div>

        {/* List */}
        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
          {filtered.map(airline => {
            const isSelected = selected === airline.name;
            return (
              <button
                key={airline.id}
                onClick={() => onSelect(airline.name)}
                className={cn(
                  'w-full flex items-center gap-3 px-4 py-3 rounded-xl border-2 text-left transition-all hover:shadow-sm',
                  isSelected
                    ? 'border-violet-600 bg-violet-50'
                    : 'border-stone-200 bg-white hover:border-violet-300',
                )}
              >
                <div className={cn(
                  'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm font-bold',
                  isSelected ? 'bg-violet-600 text-white' : 'bg-stone-100 text-stone-500',
                )}>
                  {airline.iata ?? <Plane className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={cn(
                    'text-sm font-semibold truncate',
                    isSelected ? 'text-violet-800' : 'text-stone-800',
                  )}>
                    {airline.name}
                  </p>
                  {airline.iata && (
                    <p className="text-[10px] text-stone-400 font-mono">{airline.iata}</p>
                  )}
                </div>
                {isSelected && (
                  <div className="w-5 h-5 rounded-full bg-violet-600 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 text-white" />
                  </div>
                )}
              </button>
            );
          })}

          {filtered.length === 0 && (
            <div className="text-center py-6 text-stone-400 text-sm">
              No airlines found for "{search}"
            </div>
          )}
        </div>

        {/* Custom airline entry */}
        <div className="mt-3 border-t border-stone-100 pt-3">
          {!showCustom ? (
            <button
              onClick={() => setShowCustom(true)}
              className="text-xs text-stone-500 hover:text-violet-700 transition-colors underline underline-offset-2"
            >
              + Enter airline name manually
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <input
                value={customVal}
                onChange={e => setCustomVal(e.target.value)}
                placeholder="Airline name…"
                className="flex-1 h-9 text-sm border border-stone-200 rounded-xl px-3 bg-stone-50 focus:outline-none focus:ring-2 focus:ring-violet-300/40 focus:border-violet-400"
              />
              <button
                onClick={() => {
                  if (customVal.trim()) {
                    onSelect(customVal.trim());
                    setShowCustom(false);
                    setCustomVal('');
                  }
                }}
                disabled={!customVal.trim()}
                className="px-3 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-40 transition-colors"
              >
                Use
              </button>
              <button
                onClick={() => { setShowCustom(false); setCustomVal(''); }}
                className="px-3 py-2 rounded-xl border border-stone-200 text-xs font-medium text-stone-600 hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}