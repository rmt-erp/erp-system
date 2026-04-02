// lib/api/inventory.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

const BASE = '/inventory';

// ── Types ─────────────────────────────────────────────────────────────────────
export interface NamedItem        { id: string; name: string; sortOrder: number; isActive: boolean; }
export interface MealPlanCode     { id: string; code: string; name: string; sortOrder: number; isActive: boolean; }
export interface DestinationCode  { id: string; code: string; name: string; type: string | null; sortOrder: number; isActive: boolean; }
export interface WorldAreaCode    { id: string; code: string; name: string; sortOrder: number; isActive: boolean; }
export interface SeasonDefinition { id: string; name: string; months: string | null; rateMultiplier: number; sortOrder: number; isActive: boolean; }
export interface PassengerThreshold { id: string; category: string; minPax: number; maxPax: number | null; description: string | null; }

// ── Generic fetchers ──────────────────────────────────────────────────────────
const get   = async <T>(url: string)              => { const { data } = await apiClient.get<T>(url);          return data; };
const post  = async <T>(url: string, body: any)   => { const { data } = await apiClient.post<T>(url, body);   return data; };
const patch = async <T>(url: string, body: any)   => { const { data } = await apiClient.patch<T>(url, body);  return data; };
const del   = async     (url: string)             => { await apiClient.delete(url); };

// ── Vendor Categories ─────────────────────────────────────────────────────────
export const useVendorCategories     = () => useQuery<NamedItem[]>({ queryKey: ['vendor-categories'], queryFn: () => get(`${BASE}/vendor-categories`) });
export const useCreateVendorCategory = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/vendor-categories`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-categories'] }) }); };
// FIX: was missing — backend has @Patch('vendor-categories/:id')
export const useUpdateVendorCategory = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/vendor-categories/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-categories'] }) }); };
export const useDeleteVendorCategory = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/vendor-categories/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-categories'] }) }); };

// ── Room Types ────────────────────────────────────────────────────────────────
export const useRoomTypes     = () => useQuery<NamedItem[]>({ queryKey: ['room-types'], queryFn: () => get(`${BASE}/room-types`) });
export const useCreateRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/room-types`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
// FIX: was missing — backend has @Patch('room-types/:id')
export const useUpdateRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/room-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
export const useDeleteRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/room-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };

// ── Vehicle Types ─────────────────────────────────────────────────────────────
export const useVehicleTypes     = () => useQuery<NamedItem[]>({ queryKey: ['vehicle-types'], queryFn: () => get(`${BASE}/vehicle-types`) });
export const useCreateVehicleType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/vehicle-types`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };
// FIX: was missing — backend has @Patch('vehicle-types/:id')
export const useUpdateVehicleType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/vehicle-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };
export const useDeleteVehicleType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/vehicle-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };

// ── Permit Types ──────────────────────────────────────────────────────────────
export const usePermitTypes     = () => useQuery<NamedItem[]>({ queryKey: ['permit-types'], queryFn: () => get(`${BASE}/permit-types`) });
export const useCreatePermitType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/permit-types`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['permit-types'] }) }); };
// FIX: was missing — backend has @Patch('permit-types/:id')
export const useUpdatePermitType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/permit-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['permit-types'] }) }); };
export const useDeletePermitType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/permit-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['permit-types'] }) }); };

// ── Product Types ─────────────────────────────────────────────────────────────
export const useProductTypes     = () => useQuery<NamedItem[]>({ queryKey: ['product-types'], queryFn: () => get(`${BASE}/product-types`) });
export const useCreateProductType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/product-types`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['product-types'] }) }); };
// FIX: was missing — backend has @Patch('product-types/:id')
export const useUpdateProductType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/product-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['product-types'] }) }); };
export const useDeleteProductType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/product-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['product-types'] }) }); };

// ── Meal Plans ────────────────────────────────────────────────────────────────
export const useMealPlans     = () => useQuery<MealPlanCode[]>({ queryKey: ['meal-plans'], queryFn: () => get(`${BASE}/meal-plans`) });
export const useCreateMealPlan = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { code: string; name: string }) => post<MealPlanCode>(`${BASE}/meal-plans`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-plans'] }) }); };
// FIX: was missing — backend has @Patch('meal-plans/:id')
export const useUpdateMealPlan = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<MealPlanCode>) => patch<MealPlanCode>(`${BASE}/meal-plans/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-plans'] }) }); };
export const useDeleteMealPlan = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/meal-plans/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-plans'] }) }); };

// ── Destination Codes ─────────────────────────────────────────────────────────
export const useDestinationCodes     = () => useQuery<DestinationCode[]>({ queryKey: ['destination-codes'], queryFn: () => get(`${BASE}/destination-codes`) });
export const useCreateDestinationCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { code: string; name: string; type?: string }) => post<DestinationCode>(`${BASE}/destination-codes`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['destination-codes'] }) }); };
// FIX: was missing — backend has @Patch('destination-codes/:id')
export const useUpdateDestinationCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<DestinationCode>) => patch<DestinationCode>(`${BASE}/destination-codes/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['destination-codes'] }) }); };
export const useDeleteDestinationCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/destination-codes/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['destination-codes'] }) }); };

// ── World Area Codes ──────────────────────────────────────────────────────────
export const useWorldAreaCodes     = () => useQuery<WorldAreaCode[]>({ queryKey: ['world-area-codes'], queryFn: () => get(`${BASE}/world-area-codes`) });
export const useCreateWorldAreaCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { code: string; name: string }) => post<WorldAreaCode>(`${BASE}/world-area-codes`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['world-area-codes'] }) }); };
// FIX: was missing — backend has @Patch('world-area-codes/:id')
export const useUpdateWorldAreaCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<WorldAreaCode>) => patch<WorldAreaCode>(`${BASE}/world-area-codes/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['world-area-codes'] }) }); };
export const useDeleteWorldAreaCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/world-area-codes/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['world-area-codes'] }) }); };

// ── Seasons ───────────────────────────────────────────────────────────────────
export const useSeasons     = () => useQuery<SeasonDefinition[]>({ queryKey: ['seasons'], queryFn: () => get(`${BASE}/seasons`) });
export const useCreateSeason = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; months?: string | null; rateMultiplier: number }) => post<SeasonDefinition>(`${BASE}/seasons`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons'] }) }); };
// FIX: was missing — backend has @Patch('seasons/:id')
export const useUpdateSeason = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<SeasonDefinition>) => patch<SeasonDefinition>(`${BASE}/seasons/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons'] }) }); };
export const useDeleteSeason = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/seasons/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons'] }) }); };

// ── Units ─────────────────────────────────────────────────────────────────────
export interface Unit { id: string; name: string; sortOrder: number; isActive: boolean; }
export const useUnits     = () => useQuery<Unit[]>({ queryKey: ['units'], queryFn: () => get(`${BASE}/units`) });
export const useCreateUnit = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<Unit>(`${BASE}/units`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['units'] }) }); };
export const useUpdateUnit = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<Unit>) => patch<Unit>(`${BASE}/units/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['units'] }) }); };
export const useDeleteUnit = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/units/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['units'] }) }); };

// ── Passenger Thresholds ──────────────────────────────────────────────────────
export const usePassengerThresholds      = () => useQuery<PassengerThreshold[]>({ queryKey: ['passenger-thresholds'], queryFn: () => get(`${BASE}/passenger-thresholds`) });
export const useUpsertPassengerThreshold = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: Partial<PassengerThreshold>) => post<PassengerThreshold>(`${BASE}/passenger-thresholds`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['passenger-thresholds'] }) }); };