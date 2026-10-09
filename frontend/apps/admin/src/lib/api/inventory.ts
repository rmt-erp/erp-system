// lib/api/inventory.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

const BASE = '/inventory';

// ── Types ─────────────────────────────────────────────────────────────────────
export interface NamedItem          { id: string; name: string; sortOrder: number; isActive: boolean; }
export interface VehicleType        { id: string; name: string; markupPercentage: number; sortOrder: number; minCapacity: number | null; maxCapacity: number | null; isActive: boolean; }
export interface MealPlanCode       { id: string; code: string; name: string; sortOrder: number; isActive: boolean; }
export interface DestinationCode    { id: string; code: string; name: string; type: string | null; sortOrder: number; isActive: boolean; }
export interface WorldAreaCode      { id: string; code: string; name: string; sortOrder: number; isActive: boolean; }
export interface SeasonDefinition   { id: string; name: string; months: string | null; rateMultiplier: number; sortOrder: number; isActive: boolean; }
export interface PassengerThreshold { id: string; category: string; minPax: number; maxPax: number | null; description: string | null; }
export interface Unit               { id: string; name: string; sortOrder: number; isActive: boolean; }
export interface PackageBasis       { id: string; name: string; paxSize: number | null; isGroup: boolean; minPaxSize: number | null; sortOrder: number; isActive: boolean; }
export interface RoomType { id: string; name: string; capacity: number | null; sortOrder: number; isActive: boolean; }


export type TransportPartnerType = 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE';

export interface TransportService {
    id: string;
    serviceName: string;
    rate: number;
    sortOrder: number;
    isActive: boolean;
}

export interface TransportPartner {
    id: string;
    name: string;
    description: string | null;
    markupPercentage: number;
    partnerType: TransportPartnerType;
    sortOrder: number;
    isActive: boolean;
}

export interface TransportVendorRate {
    id: string;
    vendorId: string;
    vehicleTypeId: string;
    serviceId: string;
    partnerType: TransportPartnerType;
    baseRate: number;
    partnerMargin: number;
    vehicleMarkup: number;
    km: number | null;
    totalUsd: number;
    pricingType: string | null;
    vehicleTypeName: string | null;
    serviceName: string | null;
    createdAt: string;
}

/** Internal sales person — can be assigned to an agent */
export interface SalesPerson {
    imageUrl: string;
    resourceUrls: string[];
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    sortOrder: number;
    isActive: boolean;
}

/** Inventory-managed travel agent with full profile */
export interface InventoryAgent {
    id: string;
    name: string;
    agencyAddress: string | null;
    contactPerson: string | null;
    contactNumber: string | null;
    emailId: string | null;
    invoicingEmailId: string | null;
    invoicingCurrency: string;
    /** @deprecated — use invoicingCurrency */
    currency: string;
    markupPct: number;
    pricingType: 'default' | 'agent';
    creditFacility: boolean;
    creditTerms: string | null;
    invoicingTerms: string | null;
    paymentTerms: string | null;
    invoicingCompany: string | null;
    salesPersonId: string | null;
    salesPersonIds: string[];
    salesPerson: SalesPerson | null;
    salesPersons: SalesPerson[];
    logoUrl: string | null;
    sortOrder: number;
    isActive: boolean;
}

/** Road Captain — assigned to transport vendors */
export interface RoadCaptain {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    imageUrl: string | null;
    resourceUrls: string[];
    sortOrder: number;
    isActive: boolean;
}

export type InhouseVehicleCondition = 'working' | 'in_repair' | 'damaged';

/** In-house (company-owned) vehicle — Inventory Setup → People → In-house Vehicles */
export interface InhouseVehicle {
    id: string;
    vehicleNumber: string;
    /** Resolved from the vehicle type when one is set (legacy vehicles keep their typed name). */
    vehicleName: string | null;
    /** Inventory → Vehicle Types entry this vehicle was picked from (null for legacy free-text vehicles). */
    vehicleTypeId: string | null;
    vehicleTypeName: string | null;
    roadCaptainId: string | null;
    /** Resolved server-side from roadCaptainId (null when none / since deleted). */
    roadCaptainName: string | null;
    condition: InhouseVehicleCondition | null;
    /** Document expiry dates, YYYY-MM-DD. */
    blueBookExpiry: string | null;
    insuranceExpiry: string | null;
    roadTaxExpiry: string | null;
    routePermitExpiry: string | null;
    pollutionExpiry: string | null;
    resourceUrls: string[];
    sortOrder: number;
    isActive: boolean;
}

/** Vehicle Consultant — assigned to transport operations */
export interface VehicleConsultant {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    imageUrl: string | null;
    resourceUrls: string[];
    sortOrder: number;
    isActive: boolean;
}

export interface Activity {
    id: string;
    productName: string;
    description: string | null;
    sortOrder: number;
    isActive: boolean;
}

export interface AirportSector {
  id: string;
  sectorName: string;
  fuelSurchargeRate: number;
  airportRate: number;
  baseFareRate: number; 
  sortOrder: number;
  isActive: boolean;
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export interface GuideRole {
    id: string;
    name: string;
    minCapacity: number | null;
    maxCapacity: number | null;
    sortOrder: number;
    isActive: boolean;
}


// ── Generic fetchers ──────────────────────────────────────────────────────────
const get   = async <T>(url: string)            => { const { data } = await apiClient.get<T>(url);         return data; };
const post  = async <T>(url: string, body: any) => { const { data } = await apiClient.post<T>(url, body);  return data; };
const patch = async <T>(url: string, body: any) => { const { data } = await apiClient.patch<T>(url, body); return data; };
const del   = async     (url: string)           => { await apiClient.delete(url); };

// ── Vendor Categories ─────────────────────────────────────────────────────────
export const useVendorCategories     = () => useQuery<NamedItem[]>({ queryKey: ['vendor-categories'], queryFn: () => get(`${BASE}/vendor-categories`) });
export const useCreateVendorCategory = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/vendor-categories`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-categories'] }) }); };
export const useUpdateVendorCategory = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/vendor-categories/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-categories'] }) }); };
export const useDeleteVendorCategory = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/vendor-categories/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['vendor-categories'] }) }); };

// ── Room Types ────────────────────────────────────────────────────────────────
// export const useRoomTypes      = () => useQuery<NamedItem[]>({ queryKey: ['room-types'],     queryFn: () => get(`${BASE}/room-types`) });
// export const useCreateRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/room-types`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
// export const useUpdateRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/room-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
// export const useDeleteRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/room-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
export const useRoomTypes      = () => useQuery<RoomType[]>({ queryKey: ['room-types'], queryFn: () => get(`${BASE}/room-types`) });
export const useCreateRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; capacity?: number | null }) => post<RoomType>(`${BASE}/room-types`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
export const useUpdateRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<RoomType>) => patch<RoomType>(`${BASE}/room-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };
export const useDeleteRoomType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/room-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['room-types'] }) }); };

// ── Vehicle Types (with markup) ────────────────────────────────────────────────
export const useVehicleTypes      = () => useQuery<VehicleType[]>({ queryKey: ['vehicle-types'],  queryFn: () => get(`${BASE}/vehicle-types`) });
export const useCreateVehicleType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; markupPercentage?: number; minCapacity?: number; maxCapacity?: number; }) => post<VehicleType>(`${BASE}/vehicle-types`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };
export const useUpdateVehicleType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<VehicleType>) => patch<VehicleType>(`${BASE}/vehicle-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };
export const useDeleteVehicleType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/vehicle-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };
export const useReorderVehicleTypes = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (items: { id: string; sortOrder: number }[]) => patch<VehicleType[]>(`${BASE}/vehicle-types/reorder`, { items }), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-types'] }) }); };

// ── Transport Services ────────────────────────────────────────────────────────
export const useTransportServices      = () => useQuery<TransportService[]>({ queryKey: ['transport-services'], queryFn: () => get(`${BASE}/transport-services`) });
export const useCreateTransportService = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { serviceName: string; rate: number }) => post<TransportService>(`${BASE}/transport-services`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['transport-services'] }) }); };
export const useUpdateTransportService = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<TransportService>) => patch<TransportService>(`${BASE}/transport-services/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['transport-services'] }) }); };
export const useDeleteTransportService = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/transport-services/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['transport-services'] }) }); };

// ── Product Types ─────────────────────────────────────────────────────────────
export const useProductTypes      = () => useQuery<NamedItem[]>({ queryKey: ['product-types'],  queryFn: () => get(`${BASE}/product-types`) });
export const useCreateProductType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<NamedItem>(`${BASE}/product-types`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['product-types'] }) }); };
export const useUpdateProductType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<NamedItem>) => patch<NamedItem>(`${BASE}/product-types/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['product-types'] }) }); };
export const useDeleteProductType = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/product-types/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['product-types'] }) }); };

// ── Meal Plans ────────────────────────────────────────────────────────────────
export const useMealPlans      = () => useQuery<MealPlanCode[]>({ queryKey: ['meal-plans'],     queryFn: () => get(`${BASE}/meal-plans`) });
export const useCreateMealPlan = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { code: string; name: string }) => post<MealPlanCode>(`${BASE}/meal-plans`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-plans'] }) }); };
export const useUpdateMealPlan = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<MealPlanCode>) => patch<MealPlanCode>(`${BASE}/meal-plans/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-plans'] }) }); };
export const useDeleteMealPlan = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/meal-plans/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['meal-plans'] }) }); };

// ── Destination Codes ─────────────────────────────────────────────────────────
export const useDestinationCodes      = () => useQuery<DestinationCode[]>({ queryKey: ['destination-codes'], queryFn: () => get(`${BASE}/destination-codes`) });
export const useCreateDestinationCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { code: string; name: string; type?: string }) => post<DestinationCode>(`${BASE}/destination-codes`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['destination-codes'] }) }); };
export const useUpdateDestinationCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<DestinationCode>) => patch<DestinationCode>(`${BASE}/destination-codes/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['destination-codes'] }) }); };
export const useDeleteDestinationCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/destination-codes/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['destination-codes'] }) }); };

// ── World Area Codes ──────────────────────────────────────────────────────────
export const useWorldAreaCodes      = () => useQuery<WorldAreaCode[]>({ queryKey: ['world-area-codes'], queryFn: () => get(`${BASE}/world-area-codes`) });
export const useCreateWorldAreaCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { code: string; name: string }) => post<WorldAreaCode>(`${BASE}/world-area-codes`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['world-area-codes'] }) }); };
export const useUpdateWorldAreaCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<WorldAreaCode>) => patch<WorldAreaCode>(`${BASE}/world-area-codes/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['world-area-codes'] }) }); };
export const useDeleteWorldAreaCode = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/world-area-codes/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['world-area-codes'] }) }); };

// ── Seasons ───────────────────────────────────────────────────────────────────
export const useSeasons      = () => useQuery<SeasonDefinition[]>({ queryKey: ['seasons'], queryFn: () => get(`${BASE}/seasons`) });
export const useCreateSeason = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; months?: string | null; rateMultiplier: number }) => post<SeasonDefinition>(`${BASE}/seasons`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons'] }) }); };
export const useUpdateSeason = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<SeasonDefinition>) => patch<SeasonDefinition>(`${BASE}/seasons/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons'] }) }); };
export const useDeleteSeason = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/seasons/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['seasons'] }) }); };

// ── Units ─────────────────────────────────────────────────────────────────────
export const useUnits      = () => useQuery<Unit[]>({ queryKey: ['units'], queryFn: () => get(`${BASE}/units`) });
export const useCreateUnit = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (name: string) => post<Unit>(`${BASE}/units`, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: ['units'] }) }); };
export const useUpdateUnit = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<Unit>) => patch<Unit>(`${BASE}/units/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['units'] }) }); };
export const useDeleteUnit = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/units/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['units'] }) }); };

// ── Package Bases ─────────────────────────────────────────────────────────────
export const usePackageBases       = () => useQuery<PackageBasis[]>({ queryKey: ['package-bases'], queryFn: () => get(`${BASE}/package-bases`) });
export const useCreatePackageBasis = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; paxSize?: number | null; isGroup?: boolean; minPaxSize?: number | null }) => post<PackageBasis>(`${BASE}/package-bases`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['package-bases'] }) }); };
export const useUpdatePackageBasis = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<PackageBasis>) => patch<PackageBasis>(`${BASE}/package-bases/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['package-bases'] }) }); };
export const useDeletePackageBasis = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/package-bases/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['package-bases'] }) }); };

// ── Sales Persons ─────────────────────────────────────────────────────────────
export const useSalesPersons      = () => useQuery<SalesPerson[]>({ queryKey: ['sales-persons'], queryFn: () => get(`${BASE}/sales-persons`) });
// export const useCreateSalesPerson = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; email?: string; phone?: string }) => post<SalesPerson>(`${BASE}/sales-persons`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['sales-persons'] }) }); };
export const useUpdateSalesPerson = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<SalesPerson>) => patch<SalesPerson>(`${BASE}/sales-persons/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['sales-persons'] }) }); };
export const useDeleteSalesPerson = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/sales-persons/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['sales-persons'] }) }); };

// ── Inventory Agents ──────────────────────────────────────────────────────────
export const useInventoryAgents      = () => useQuery<InventoryAgent[]>({ queryKey: ['inventory-agents'], queryFn: () => get(`${BASE}/agents`) });
export const useCreateInventoryAgent = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: Omit<InventoryAgent, 'id' | 'sortOrder' | 'isActive' | 'salesPerson' | 'salesPersons'>) => post<InventoryAgent>(`${BASE}/agents`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-agents'] }) }); };
export const useUpdateInventoryAgent = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<InventoryAgent>) => patch<InventoryAgent>(`${BASE}/agents/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-agents'] }) }); };
export const useDeleteInventoryAgent = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/agents/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory-agents'] }) }); };

// ── Road Captains ─────────────────────────────────────────────────────────────
export const useRoadCaptains      = () => useQuery<RoadCaptain[]>({ queryKey: ['road-captains'], queryFn: () => get(`${BASE}/road-captains`) });
export const useUpdateRoadCaptain = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<RoadCaptain>) => patch<RoadCaptain>(`${BASE}/road-captains/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['road-captains'] }) }); };
export const useDeleteRoadCaptain = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/road-captains/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['road-captains'] }) }); };

// ── In-house Vehicles ─────────────────────────────────────────────────────────
export type InhouseVehicleDocKey = 'blueBookExpiry' | 'insuranceExpiry' | 'roadTaxExpiry' | 'routePermitExpiry' | 'pollutionExpiry';

/** Expired / expiring document, as returned by GET /inventory/inhouse-vehicles/expiry-alerts (most urgent first). */
export interface InhouseVehicleExpiryAlert {
  vehicleId: string;
  vehicleNumber: string;
  vehicleName: string | null;
  documentKey: InhouseVehicleDocKey;
  documentLabel: string;
  expiryDate: string;
  /** Negative = already expired, 0 = expires today. */
  daysLeft: number;
  status: 'expired' | 'expiring';
}

export type InhouseVehicleInput = {
  vehicleNumber: string;
  vehicleName?: string | null;
  vehicleTypeId?: string | null;
  roadCaptainId?: string | null;
  condition?: InhouseVehicleCondition | null;
  blueBookExpiry?: string | null;
  insuranceExpiry?: string | null;
  roadTaxExpiry?: string | null;
  routePermitExpiry?: string | null;
  pollutionExpiry?: string | null;
  resourceUrls?: string[];
  isActive?: boolean;
};
export const useInhouseVehicles      = () => useQuery<InhouseVehicle[]>({ queryKey: ['inhouse-vehicles'], queryFn: () => get(`${BASE}/inhouse-vehicles`) });
// Key is nested under ['inhouse-vehicles'] so every create/update/delete below refreshes the alerts too.
export const useInhouseVehicleExpiryAlerts = (days = 30) => useQuery<InhouseVehicleExpiryAlert[]>({
  queryKey: ['inhouse-vehicles', 'expiry-alerts', days],
  queryFn: () => get(`${BASE}/inhouse-vehicles/expiry-alerts?days=${days}`),
  retry: false,
  staleTime: 60_000,
});
export const useCreateInhouseVehicle = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: InhouseVehicleInput) => post<InhouseVehicle>(`${BASE}/inhouse-vehicles`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['inhouse-vehicles'] }) }); };
export const useUpdateInhouseVehicle = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<InhouseVehicleInput>) => patch<InhouseVehicle>(`${BASE}/inhouse-vehicles/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['inhouse-vehicles'] }) }); };
export const useDeleteInhouseVehicle = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/inhouse-vehicles/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['inhouse-vehicles'] }) }); };

// ── Vehicle Consultants ───────────────────────────────────────────────────────
export const useCreateRoadCaptain = () => { const qc = useQueryClient(); return useMutation({
  mutationFn: (dto: { name: string; email?: string | null; phone?: string | null; imageUrl?: string | null; resourceUrls: string[] }) =>
    post<RoadCaptain>(`${BASE}/road-captains`, dto),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['road-captains'] })
}); };

export const useCreateVehicleConsultant = () => { const qc = useQueryClient(); return useMutation({
  mutationFn: (dto: { name: string; email?: string | null; phone?: string | null; imageUrl?: string | null; resourceUrls: string[] }) =>
    post<VehicleConsultant>(`${BASE}/vehicle-consultants`, dto),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-consultants'] })
}); };

export const useCreateSalesPerson = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; email?: string | null; phone?: string | null;  imageUrl?: string | null; resourceUrls: string[] }) => post<SalesPerson>(`${BASE}/sales-persons`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['sales-persons'] }) }); };

export const useVehicleConsultants      = () => useQuery<VehicleConsultant[]>({ queryKey: ['vehicle-consultants'], queryFn: () => get(`${BASE}/vehicle-consultants`) });
export const useUpdateVehicleConsultant = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<VehicleConsultant>) => patch<VehicleConsultant>(`${BASE}/vehicle-consultants/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-consultants'] }) }); };
export const useDeleteVehicleConsultant = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/vehicle-consultants/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-consultants'] }) }); };

// ── Passenger Thresholds ──────────────────────────────────────────────────────
export const usePassengerThresholds      = () => useQuery<PassengerThreshold[]>({ queryKey: ['passenger-thresholds'], queryFn: () => get(`${BASE}/passenger-thresholds`) });
export const useUpsertPassengerThreshold = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: Partial<PassengerThreshold>) => post<PassengerThreshold>(`${BASE}/passenger-thresholds`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['passenger-thresholds'] }) }); };

// ── Guide Roles ───────────────────────────────────────────────────────────────
export const useGuideRoles      = () => useQuery<GuideRole[]>({ queryKey: ['guide-roles'], queryFn: () => get(`${BASE}/guide-roles`) });
export const useCreateGuideRole = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { name: string; minCapacity?: number; maxCapacity?: number }) => post<GuideRole>(`${BASE}/guide-roles`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['guide-roles'] }) }); };
export const useUpdateGuideRole = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<GuideRole>) => patch<GuideRole>(`${BASE}/guide-roles/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['guide-roles'] }) }); };
export const useDeleteGuideRole = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/guide-roles/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['guide-roles'] }) }); };

export const useActivities      = () => useQuery<Activity[]>({ queryKey: ['activities'], queryFn: () => get(`${BASE}/activities`) });
export const useCreateActivity  = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (dto: { productName: string; description?: string }) => post<Activity>(`${BASE}/activities`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }) }); };
export const useUpdateActivity  = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, ...dto }: { id: string } & Partial<Activity>) => patch<Activity>(`${BASE}/activities/${id}`, dto), onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }) }); };
export const useDeleteActivity  = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id: string) => del(`${BASE}/activities/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }) }); };


export const useAirportSectors = () =>
  useQuery<AirportSector[]>({
    queryKey: ['airport-sectors'],
    queryFn:  () => get(`${BASE}/airport-sectors`),
  });
 
export const useCreateAirportSector = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { sectorName: string; }) =>
      post<AirportSector>(`${BASE}/airport-sectors`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['airport-sectors'] }),
  });
};
 
export const useUpdateAirportSector = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & Partial<AirportSector>) =>
      patch<AirportSector>(`${BASE}/airport-sectors/${id}`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['airport-sectors'] }),
  });
};
 
export const useDeleteAirportSector = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`${BASE}/airport-sectors/${id}`),
    onSuccess:  () => qc.invalidateQueries({ queryKey: ['airport-sectors'] }),
  });
};
 
export const useImportAirportSectors = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<ImportResult> => {
      const form = new FormData();
      form.append('file', file);
      const { data } = await apiClient.post<ImportResult>(
        `/inventory/upload/airport-sectors/import`,
        form,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['airport-sectors'] }),
  });
};
 

// ── File Upload helpers ───────────────────────────────────────────────────────

export async function uploadAgentLogo(file: File): Promise<{ url: string }> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post<{ url: string }>(
    '/inventory/upload/agent-logo',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return data;
}

export async function uploadPersonImage(
  file: File,
  type: 'road-captain' | 'vehicle-consultant' | 'sales-person' | 'inhouse-vehicle',
): Promise<{ url: string }> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post<{ url: string }>(
    `/inventory/upload/person-image/${type}`,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return data;
}

export async function uploadPersonResource(
  file: File,
  type: 'road-captain' | 'vehicle-consultant' | 'sales-person' | 'inhouse-vehicle',
): Promise<{ url: string }> {
  const form = new FormData();
  form.append('files', file);
  const { data } = await apiClient.post<{ urls: string[] }>(
    `/inventory/upload/person-resource/${type}`,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return { url: data.urls[0] };
}

/** Uploads one or more photos attached directly to an itinerary day (plan page). */
export async function uploadItineraryDayImages(files: File[]): Promise<{ urls: string[] }> {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  const { data } = await apiClient.post<{ urls: string[] }>(
    '/inventory/upload/itinerary-day-images',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return data;
}