'use client';

/**
 * useFiscalYear
 *
 * Single source of truth for the "currently selected fiscal year" across
 * vendors, services, and itineraries.
 *
 * ── How it works ──────────────────────────────────────────────────────────
 *  • On mount it fetches all fiscal years, picks the active one as default,
 *    and persists the selection in localStorage so it survives page navigation.
 *  • Any page that needs fiscal-year-scoped data calls this hook and passes
 *    `selectedFyId` as `fiscalYearId` to its list/create API calls.
 *  • The FY selector UI component (FiscalYearSelector) is exported separately
 *    so it can be dropped into any page header.
 *
 * Usage:
 *   const { selectedFyId, selectedFy, years, setSelectedFyId, loading } = useFiscalYear();
 */

import { useState, useEffect, useCallback } from 'react';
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

export function useFiscalYear() {
  const [years,          setYears]          = useState<FiscalYearOption[]>([]);
  const [selectedFyId,   setSelectedFyIdRaw] = useState<string | null>(null);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState<string | null>(null);

  // Load fiscal years once on mount
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fiscalYearApi.getAll()
      .then((data: any[]) => {
        if (cancelled) return;
        setYears(data as FiscalYearOption[]);

        // Restore persisted selection, or fall back to active FY, then first FY
        const persisted = localStorage.getItem(LS_KEY);
        const match     = persisted && data.find((y: any) => y.id === persisted);
        const activeFy  = data.find((y: any) => y.isActive);
        const fallback  = activeFy ?? data[0];
        setSelectedFyIdRaw(match ? persisted : (fallback?.id ?? null));
      })
      .catch((e: any) => {
        if (!cancelled) setError(e?.message ?? 'Failed to load fiscal years');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const setSelectedFyId = useCallback((id: string) => {
    setSelectedFyIdRaw(id);
    try { localStorage.setItem(LS_KEY, id); } catch {}
  }, []);

  const selectedFy = years.find(y => y.id === selectedFyId) ?? null;

  return {
    years,
    selectedFyId,
    selectedFy,
    setSelectedFyId,
    loading,
    error,
  };
}