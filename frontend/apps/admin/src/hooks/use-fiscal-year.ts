'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { fiscalYearApi } from '@/lib/api/clientApi';

export interface FiscalYearOption {
  id:          string;
  name:        string;
  startDateAd: string;
  endDateAd:   string;
  isActive:    boolean;
  isClosed:    boolean;
}

const LS_KEY = 'erp_selected_fiscal_year_id';

// ── Module-level shared state ─────────────────────────────────────────────────
// All hook instances share these, so changing FY in the navbar instantly
// updates every page that uses useFiscalYear().

let _years:   FiscalYearOption[] = [];
let _fyId:    string | null = null;
let _loading: boolean = true;
let _promise: Promise<FiscalYearOption[]> | null = null;

type Listener = () => void;
const _listeners = new Set<Listener>();

function notify() {
  _listeners.forEach(fn => fn());
}

function setFyId(id: string) {
  _fyId = id;
  try { localStorage.setItem(LS_KEY, id); } catch {}
  notify();
}

function fetchYears(): Promise<FiscalYearOption[]> {
  if (_years.length > 0) return Promise.resolve(_years);
  if (_promise) return _promise;

  _promise = fiscalYearApi
    .getAll()
    .then((data: any[]) => {
      _years   = data as FiscalYearOption[];
      _loading = false;

      // Restore persisted selection or default to active FY
      const persisted = typeof window !== 'undefined' ? localStorage.getItem(LS_KEY) : null;
      const valid     = persisted && _years.find(y => y.id === persisted);
      if (!valid) {
        const active   = _years.find(y => y.isActive);
        const fallback = active ?? _years[0];
        if (fallback) {
          _fyId = fallback.id;
          try { localStorage.setItem(LS_KEY, fallback.id); } catch {}
        }
      } else {
        _fyId = persisted;
      }

      notify();
      return _years;
    })
    .catch((e) => {
      _loading = false;
      _promise = null; // allow retry
      notify();
      throw e;
    });

  return _promise;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useFiscalYear() {
  const [, rerender] = useState(0);
  const retried = useRef(false);

  // Subscribe to module-level changes
  useEffect(() => {
    const listener: Listener = () => rerender(n => n + 1);
    _listeners.add(listener);
    return () => { _listeners.delete(listener); };
  }, []);

  // Kick off fetch on first mount (no-op if already fetched/fetching)
  useEffect(() => {
    if (_years.length > 0) return;

    fetchYears().catch(() => {
      // Retry once after 2 s (token might not be ready yet)
      if (!retried.current) {
        retried.current = true;
        _promise = null;
        setTimeout(() => fetchYears().catch(() => {}), 2000);
      }
    });
  }, []);

  const setSelectedFyId = useCallback((id: string) => {
    setFyId(id);
  }, []);

  const selectedFy = _years.find(y => y.id === _fyId) ?? null;

  return {
    years:          _years,
    selectedFyId:   _fyId,
    selectedFy,
    setSelectedFyId,
    loading:        _loading,
    error:          null,
  };
}