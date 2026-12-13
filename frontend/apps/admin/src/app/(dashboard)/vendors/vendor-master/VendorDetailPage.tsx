// vendor-detail/VendorDetailPage.tsx
// Main orchestrator — imports and wires all tab components
'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  AlertCircle,
  LayoutDashboard, Hotel, BedDouble, Utensils, Package,
  CreditCard, ShieldCheck, FileText, Truck, Users, History,
  Activity,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, inventoryApi, type PartnerGroupDetail, type InventoryRoomTypeItem } from '@/lib/api/vendorApi';
import { useCurrencyConverter } from '@/app/(dashboard)/vendors/components/vendorShared';
import { serviceApi } from '@/lib/api/serviceApi';
import { apiClient } from '@/lib/api/client';
import type { Vendor, VendorChangeLog } from '../../../types/vendor';
import { ActivityRatesTab, ActivityPackagesTab } from '../components/ActivityTab';
import { usePermission } from '@/hooks/use-permission';
import { useIsSales } from '@/hooks/use-is-sales';
import { useAuthStore } from '@/store/auth.store';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';



// ── Sub-components ────────────────────────────────────────────────────────────
import { VendorDetailHeader, type AnyTabId, type Tab } from '../components/vendorDetail/VendorDetailHeader';
import { LoadingSkeleton, fmtDate } from '../components/vendorDetail/Shared';
import { DashboardTab } from '../components/vendorDetail/DashboardTab';
import { HotelInventoryTab, RoomRatesTab, MealsTab, PackagesTab, AirlinePricingTab } from '../components/vendorDetail/HotelTabs';
import { HotelValidityViews } from '../components/vendorDetail/HotelValidityViews';
import { FinancialTab, PoliciesTab, DocsTab } from '../components/vendorDetail/FinancialPoliciesDocs';
import { AgentTab } from '../components/vendorDetail/AgentTab';
import { ChangeLogsTab } from '../components/vendorDetail/ChangeLogsTab';
import { TransportPricingTab, VehicleDetailsTab } from '../components/vendorDetail/TransportTab';

// ── Tab configurations ────────────────────────────────────────────────────────
const HOTEL_TABS: readonly Tab[] = [
  { id: 'dashboard',   label: 'Dashboard',      icon: LayoutDashboard },
  { id: 'inventory',   label: 'Hotel Inventory', icon: Hotel           },
  { id: 'rates',       label: 'Room Rates',      icon: BedDouble       },
  { id: 'meals',       label: 'Meals & Services',icon: Utensils        },
  { id: 'packages',    label: 'Packages',        icon: Package         },
  { id: 'financial',   label: 'Financial',       icon: CreditCard      },
  { id: 'policies',    label: 'Policies',        icon: ShieldCheck     },
  { id: 'docs',        label: 'Documents',       icon: FileText        },
  { id: 'agent',       label: 'Agent',           icon: Users           },
  { id: 'change-logs', label: 'Change Logs',     icon: History         },
];

const TRANSPORT_TABS: readonly Tab[] = [
  { id: 'dashboard',          label: 'Dashboard',        icon: LayoutDashboard },
  { id: 'transport_pricing',  label: 'Transport Pricing',icon: Truck           },
  { id: 'vehicle-details',    label: 'Vehicle & Crew',   icon: Truck           },
  { id: 'financial',          label: 'Financial',        icon: CreditCard      },
  { id: 'policies',           label: 'Policies',         icon: ShieldCheck     },
  { id: 'docs',               label: 'Documents',        icon: FileText        },
  { id: 'agent',              label: 'Agent',            icon: Users           },
  { id: 'change-logs',        label: 'Change Logs',      icon: History         },
];

const AIRLINE_TABS: readonly Tab[] = [
  { id: 'dashboard',    label: 'Dashboard',      icon: LayoutDashboard },
  { id: 'airline_rates',label: 'Airline Pricing',icon: Package         },
  { id: 'financial',    label: 'Financial',      icon: CreditCard      },
  { id: 'policies',     label: 'Policies',       icon: ShieldCheck     },
  { id: 'docs',         label: 'Documents',      icon: FileText        },
  { id: 'agent',        label: 'Agent',          icon: Users           },
  { id: 'change-logs',  label: 'Change Logs',    icon: History         },
];

const ACTIVITY_TABS: readonly Tab[] = [
  { id: 'dashboard',       label: 'Dashboard',       icon: LayoutDashboard },
  { id: 'activity_rates',  label: 'Activity Rates',  icon: Activity        },
  { id: 'packages',        label: 'Packages',        icon: Package         },
  { id: 'financial',       label: 'Financial',        icon: CreditCard      },
  { id: 'policies',        label: 'Policies',         icon: ShieldCheck     },
  { id: 'docs',            label: 'Documents',        icon: FileText        },
  { id: 'agent',           label: 'Agent',            icon: Users           },
  { id: 'change-logs',     label: 'Change Logs',      icon: History         },
];

// Partner Inbound: same as Activity Supplier, but no Packages tab.
const PARTNER_INBOUND_TABS: readonly Tab[] = ACTIVITY_TABS.filter(t => t.id !== 'packages');

const DEFAULT_TABS: readonly Tab[] = [
  { id: 'dashboard',   label: 'Dashboard',  icon: LayoutDashboard },
  { id: 'meals',       label: 'Services',   icon: Utensils        },
  { id: 'financial',   label: 'Financial',  icon: CreditCard      },
  { id: 'policies',    label: 'Policies',   icon: ShieldCheck     },
  { id: 'docs',        label: 'Documents',  icon: FileText        },
  { id: 'agent',       label: 'Agent',      icon: Users           },
  { id: 'change-logs', label: 'Change Logs',icon: History         },
];

// Tabs hidden from Sales-department users, per vendor category.
// Any tab not listed here stays visible.
const SALES_HIDDEN_TABS: Record<string, readonly AnyTabId[]> = {
  'Hotel / Lodge':     ['dashboard', 'financial', 'docs', 'change-logs'],
  'Transport':         ['dashboard', 'financial', 'policies', 'docs'],
  'Airline':           ['dashboard', 'financial', 'docs'],
  'Activity Supplier': ['dashboard', 'financial', 'docs'],   // Financial = tax reg + bank details; Documents = KYC
  'Partner Inbound':   ['dashboard', 'financial', 'docs'],
};

// Change Logs are visible to Super Admin only (every vendor category).
const isSuperAdminRole = (role: string) => {
  const k = (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return k === 'superadmin' || k === 'superadministrator';
};

function getTabsForCategory(name: string): readonly Tab[] {
  if (name === 'Hotel / Lodge') return HOTEL_TABS;
  if (name === 'Transport')     return TRANSPORT_TABS;
  if (name === 'Airline')       return AIRLINE_TABS;
  if (name === 'Activity Supplier')    return ACTIVITY_TABS;   // ← ADD
  if (name === 'Partner Inbound')      return PARTNER_INBOUND_TABS;
  return DEFAULT_TABS;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
async function resolveLinkedServiceVendor(rawLinkedId: string): Promise<any | null> {
  let ids: string[];
  try {
    const parsed = JSON.parse(rawLinkedId);
    ids = Array.isArray(parsed) ? parsed : [rawLinkedId];
  } catch {
    ids = [rawLinkedId];
  }

  const results = await Promise.allSettled(ids.map(sid => serviceApi.get(sid)));
  const valid = results
    .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
    .map(r => r.value)
    .filter(Boolean);

  if (valid.length === 0) return null;
  if (valid.length === 1) {
    return {
      ...valid[0],
      mealExtraServices: valid[0].airlineServices ?? valid[0].mealExtraServices ?? [],
      linkedServices: valid,
    };
  }
  return {
    ...valid[0],
    name: valid.map((s: any) => s.name).join(', '),
    mealExtraServices: valid.flatMap((s: any) => s.airlineServices ?? s.mealExtraServices ?? []),
    transportVendorRates: valid.flatMap((s: any) => s.transportVendorRates ?? []),
    linkedServices: valid,
  };
}

// ── Main page ─────────────────────────────────────────────────────────────────
interface VendorDetailPageProps { vendorId?: string; }

export default function VendorDetailPage({ vendorId: propId }: VendorDetailPageProps) {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id     = propId ?? params?.id;

  // Reports false until the auth store has hydrated, so Change Logs never flash for other users.
  const authHydrated  = useAuthStore((s) => s._hasHydrated);
  const authRoles     = useAuthStore((s) => s.user?.roles);
  const isSuperAdmin  = authHydrated && (authRoles ?? []).some(isSuperAdminRole);
  const isSales   = useIsSales();   // Sales department → read-only, restricted tabs, no nett / margins
  const canView   = usePermission('vendors.view');
  const canDelete = usePermission('vendors.delete') && !isSales;

  const [vendor,                  setVendor]                  = useState<Vendor | null>(null);
  const [group,                   setGroup]                   = useState<PartnerGroupDetail | null>(null);
  const [inventoryRTs,            setInventoryRTs]            = useState<InventoryRoomTypeItem[]>([]);
  const [mealPlanCodes,           setMealPlanCodes]           = useState<{ code: string; name: string; items?: string[] }[]>([]);
  const [usdRate,                 setUsdRate]                 = useState<number | null>(null);
  const [loading,                 setLoading]                 = useState(true);
  const [error,                   setError]                   = useState<string | null>(null);
  const [deleteConfirm,           setDeleteConfirm]           = useState(false);
  const [deleting,                setDeleting]                = useState(false);
  const [activeTab,               setActiveTab]               = useState<AnyTabId>('dashboard');
  const [recentLogs,              setRecentLogs]              = useState<VendorChangeLog[]>([]);
  const [linkedServiceVendor,     setLinkedServiceVendor]     = useState<any | null>(null);
  const [roadCaptainDetails,      setRoadCaptainDetails]      = useState<any[]>([]);
  const [vehicleConsultantDetail, setVehicleConsultantDetail] = useState<any | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [{ vendor: v, partnerGroup: g }, rt, usd, mp, logs] = await Promise.all([
        vendorApi.getWithGroup(id as string),
        inventoryApi.listRoomTypes(),
        inventoryApi.getUSDRate(),
        inventoryApi.getMealPlans().catch(() => []),
        vendorApi.getRecentChangeLogs(id as string).catch(() => []),
      ]);
      setVendor(v);
      setGroup(g);
      setInventoryRTs(rt);
      setUsdRate(usd);
      setMealPlanCodes(mp ?? []);
      setRecentLogs(logs);

      const rawLinkedId = (v as any).selectedInventoryVendorId;
      if (rawLinkedId) {
        try {
          setLinkedServiceVendor(await resolveLinkedServiceVendor(rawLinkedId));
        } catch {
          setLinkedServiceVendor(null);
        }
      } else {
        setLinkedServiceVendor(null);
      }

      // Load road captain(s) & vehicle consultant details
      const rawRcIds: string[] = Array.isArray((v as any).roadCaptainIds) ? (v as any).roadCaptainIds
        : (v as any).roadCaptainId ? [(v as any).roadCaptainId] : [];
      const vcId = (v as any).vehicleConsultantId;
      if (rawRcIds.length > 0 || vcId) {
        const [rcList, vcList] = await Promise.allSettled([
          rawRcIds.length > 0 ? apiClient.get('/inventory/road-captains').then(r => r.data as any[]) : Promise.resolve([]),
          vcId ? apiClient.get('/inventory/sales-persons').then(r => r.data as any[]) : Promise.resolve([]),
        ]);
        const allRcs = rcList.status === 'fulfilled' ? rcList.value : [];
        setRoadCaptainDetails(
          rawRcIds.length > 0
            ? rawRcIds.map(id => allRcs.find((x: any) => x.id === id)).filter(Boolean)
            : [],
        );
        setVehicleConsultantDetail(
          vcId && vcList.status === 'fulfilled'
            ? (vcList.value.find((x: any) => x.id === vcId) ?? null)
            : null,
        );
      } else {
        setRoadCaptainDetails([]);
        setVehicleConsultantDetail(null);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load vendor.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (vendor) setActiveTab('dashboard'); }, [vendor?.id]);

  // Refresh vendor after a revert (stays on change-logs tab)
  const handleRevertSuccess = useCallback(async () => {
    if (!id) return;
    try {
      const [{ vendor: v, partnerGroup: g }, logs] = await Promise.all([
        vendorApi.getWithGroup(id as string),
        vendorApi.getRecentChangeLogs(id as string).catch(() => []),
      ]);
      setVendor(v);
      setGroup(g);
      setRecentLogs(logs);

      const rawLinkedId = (v as any).selectedInventoryVendorId;
      if (rawLinkedId) {
        try {
          setLinkedServiceVendor(await resolveLinkedServiceVendor(rawLinkedId));
        } catch {
          setLinkedServiceVendor(null);
        }
      } else {
        setLinkedServiceVendor(null);
      }
    } catch {
      // Non-fatal — revert succeeded, this is just a refresh
    }
  }, [id]);

  const handleDelete = async () => {
    if (!canDelete) return;
    if (!deleteConfirm) { setDeleteConfirm(true); return; }
    setDeleting(true);
    try {
      await vendorApi.remove(id as string);
      router.push('/vendors/vendor-master');
    } catch (e: any) {
      setError(e?.message ?? 'Failed to delete.');
      setDeleting(false);
      setDeleteConfirm(false);
    }
  };

  // ── Derived values ──────────────────────────────────────────────────────────
  const currency  = vendor?.currency ?? 'NPR';
  const fitMargin = Number(group?.fitMargin  ?? 0);
  const gitMargin = Number(group?.gitMargin  ?? 0);
  const { toUsd } = useCurrencyConverter(currency, usdRate);

  if (!canView) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <AccessDeniedFallback mode="inline" action="view this vendor" />
      </div>
    );
  }

  if (loading) return <LoadingSkeleton />;

  if (error || !vendor) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-xl border border-red-200 px-8 py-10 text-center max-w-sm">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-800 mb-1">Failed to load vendor</p>
          <p className="text-xs text-slate-500 mb-5">{error ?? 'Vendor not found.'}</p>
          <button
            onClick={load}
            className="px-5 py-2 bg-slate-900 text-white text-sm rounded-lg hover:bg-slate-700 transition-colors"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const catName  = vendor.category?.name ?? '';
  const allTabs  = getTabsForCategory(catName);
  const hiddenTabs: readonly AnyTabId[] = [
    ...(isSales ? (SALES_HIDDEN_TABS[catName] ?? []) : []),
    ...(isSuperAdmin ? [] : (['change-logs'] as const)),
  ];
  const tabs: readonly Tab[] = hiddenTabs.length
    ? allTabs.filter(t => !hiddenTabs.includes(t.id))
    : allTabs;

  // Always render a tab the user is allowed to see (Sales lands on the first allowed tab,
  // never on the hidden Dashboard).
  const currentTab: AnyTabId = tabs.some(t => t.id === activeTab)
    ? activeTab
    : (tabs[0]?.id ?? 'dashboard');

  // ── Tab counts ──────────────────────────────────────────────────────────────
  const meals    = (vendor.mealExtraServices ?? []) as any[];
  const mealRows = meals.filter(m => !m.routeType && !m.vehicleType);
  const extra    = ((vendor as any).additionalProducts ?? []) as any[];

  const tabCounts: Record<string, number> = {
    dashboard:        0,
    inventory:        ((vendor as any).hotelRooms ?? []).length,
    rates:            (vendor.roomTypeRates ?? []).length,
    meals:            mealRows.length + extra.filter((p: any) => p.unit !== '__package__').length,
    packages:         extra.filter((p: any) => p.unit === '__package__').length,
    financial:        0,
    policies:         ((vendor.childPricing ?? []) as any[]).length
                    + ((vendor as any).paymentConditions?.length ?? 0)
                    + ((vendor.cancellationPolicy ?? []) as any[]).length
                    + ((vendor.agentPricing ?? []) as any[]).length,
    docs:             [
                        vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance,
                        vendor.docMasterAgreement, vendor.docBusinessLicense,
                      ].filter(Boolean).length,
    transport_pricing: (
      ((vendor as any).transportVendorRates?.length ?? 0) > 0
        ? (vendor as any).transportVendorRates.length
        : (linkedServiceVendor?.transportVendorRates?.length ?? 0)
    ),
    'vehicle-details': (
      (Array.isArray((vendor as any).vehicles) ? (vendor as any).vehicles.length : 0) ||
      (vendor as any).vehicleNumber || (vendor as any).vehicleTypeName ||
      (Array.isArray((vendor as any).roadCaptainIds) ? (vendor as any).roadCaptainIds.length : 0) ||
      (vendor as any).roadCaptainName || (vendor as any).vehicleConsultantName
    ) ? 1 : 0,
    airline_rates: linkedServiceVendor
      ? (linkedServiceVendor.linkedServices ?? [linkedServiceVendor])
          .reduce((sum: number, svc: any) => sum + ((svc.airlineV2?.sectors ?? []).length), 0)
      : 0,
    agent:       ((vendor.agentPricing ?? []) as any[]).length,
    activity_rates: ((vendor as any).activityVendorRates ?? []).length,
    'change-logs': 0,
  };

  // ── Transport rates to display ──────────────────────────────────────────────
  const transportRates =
    ((vendor as any).transportVendorRates ?? []).length > 0
      ? (vendor as any).transportVendorRates
      : (linkedServiceVendor?.transportVendorRates ?? []);

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-slate-50">
      <VendorDetailHeader
        vendor={vendor}
        vendorId={id as string}
        tabs={tabs}
        activeTab={currentTab}
        tabCounts={tabCounts}
        onTabChange={setActiveTab}
        deleteConfirm={deleteConfirm}
        deleting={deleting}
        onDelete={handleDelete}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-5 w-full max-w-5xl mx-auto">

          {currentTab === 'dashboard' && (
            <DashboardTab
              vendor={vendor}
              fitMargin={fitMargin}
              gitMargin={gitMargin}
              toUsd={toUsd}
              currency={currency}
              recentLogs={isSuperAdmin ? recentLogs : []}
              showRecentActivity={isSuperAdmin}
              onViewAllLogs={() => setActiveTab('change-logs')}
              linkedServiceVendor={linkedServiceVendor}
            />
          )}

          {currentTab === 'inventory' && (
            <HotelInventoryTab vendor={vendor} />
          )}

          {currentTab === 'rates' && (
            <HotelValidityViews vendor={vendor} render={v => (
              <RoomRatesTab
                vendor={v}
                fitMargin={fitMargin}
                gitMargin={gitMargin}
                inventoryRoomTypes={inventoryRTs}
                toUsd={toUsd}
                currency={currency}
                mealPlanCodes={mealPlanCodes}
              />
            )} />
          )}

          {currentTab === 'meals' && (
            <HotelValidityViews vendor={vendor} render={v => (
              <MealsTab
                vendor={v}
                fitMargin={fitMargin}
                gitMargin={gitMargin}
                toUsd={toUsd}
                currency={currency}
              />
            )} />
          )}

          {currentTab === 'packages' && (
            catName === 'Activity Supplier' ? (
              <HotelValidityViews vendor={vendor} render={v => (
                <ActivityPackagesTab
                  vendor={v}
                  markupPct={Number((group as any)?.markupPercentage ?? 0)}
                  toUsd={toUsd}
                  currency={currency}
                />
              )} />
            ) : (
              <HotelValidityViews vendor={vendor} render={v => (
                <PackagesTab
                  vendor={v}
                  fitMargin={fitMargin}
                  gitMargin={gitMargin}
                  toUsd={toUsd}
                  currency={currency}
                />
              )} />
            )
          )}

          {currentTab === 'transport_pricing' && (
            <TransportPricingTab
              rates={transportRates}
              linkedServiceVendor={linkedServiceVendor}
            />
          )}

          {currentTab === 'vehicle-details' && (
            <VehicleDetailsTab
              vendor={vendor}
              roadCaptainDetails={roadCaptainDetails}
              vehicleConsultantDetail={vehicleConsultantDetail}
            />
          )}

          {currentTab === 'airline_rates' && (
            <AirlinePricingTab
              vendor={vendor}
              fitMargin={fitMargin}
              gitMargin={gitMargin}
              toUsd={toUsd}
              currency={currency}
              linkedServiceVendor={linkedServiceVendor}
            />
          )}

          {currentTab === 'financial' && (
            <FinancialTab vendor={vendor} group={group} />
          )}

          {currentTab === 'policies' && (
            <PoliciesTab
              vendor={vendor}
              fitMargin={fitMargin}
              gitMargin={gitMargin}
              toUsd={toUsd}
              currency={currency}
            />
          )}

          {currentTab === 'docs' && (
            <DocsTab vendor={vendor} />
          )}

          {currentTab === 'agent' && (
            <AgentTab
              vendor={vendor}
              toUsd={toUsd}
              currency={currency}
              linkedServiceVendor={linkedServiceVendor}
            />
          )}

          {currentTab === 'activity_rates' && (
            <HotelValidityViews vendor={vendor} render={v => <ActivityRatesTab vendor={v} />} />
          )}

          {currentTab === 'change-logs' && isSuperAdmin && (
            <ChangeLogsTab
              vendorId={id as string}
              onRevertSuccess={handleRevertSuccess}
            />
          )}

          {/* Footer timestamps */}
          <div className="flex items-center justify-between text-[10px] text-slate-400 mt-6 pt-4 border-t border-slate-200">
            <span>Created {fmtDate(vendor.createdAt?.toString())}</span>
            <span>Updated {fmtDate(vendor.updatedAt?.toString())}</span>
          </div>
        </div>
      </div>
    </div>
  );
}