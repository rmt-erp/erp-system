import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface FiscalYearOption {
  id:          string;
  name:        string;
  startDateAd: string;
  endDateAd:   string;
  isActive:    boolean;
  isClosed:    boolean;
}

interface FiscalYearState {
  years:         FiscalYearOption[];
  selectedFyId:  string | null;
  loading:       boolean;
  error:         string | null;
  _hasHydrated:  boolean;

  setYears:         (years: FiscalYearOption[]) => void;
  setSelectedFyId:  (id: string) => void;
  setLoading:       (v: boolean) => void;
  setError:         (e: string | null) => void;
  setHasHydrated:   (v: boolean) => void;
}

export const useFiscalYearStore = create<FiscalYearState>()(
  persist(
    (set) => ({
      years:         [],
      selectedFyId:  null,
      loading:       true,
      error:         null,
      _hasHydrated:  false,

      setYears:        (years)        => set({ years }),
      setSelectedFyId: (selectedFyId) => set({ selectedFyId }),
      setLoading:      (loading)      => set({ loading }),
      setError:        (error)        => set({ error }),
      setHasHydrated:  (v)            => set({ _hasHydrated: v }),
    }),
    {
      name: 'erp_selected_fiscal_year',
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      // Only persist the selected ID — re-fetch years fresh on mount
      partialize: (state) => ({ selectedFyId: state.selectedFyId }),
      onRehydrateStorage: () => (state) => state?.setHasHydrated(true),
    }
  )
);