"use client";

import React, { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission, usePermissions } from "@/hooks/use-permission";
import { Info } from "lucide-react";
import {
  useProductTypes, useCreateProductType, useDeleteProductType, useUpdateProductType,
  useUnits, useCreateUnit, useDeleteUnit, useUpdateUnit,
  useGuideRoles, useCreateGuideRole, useDeleteGuideRole, useUpdateGuideRole,
  useSalesPersons,
  type InventoryAgent, type RoadCaptain, type VehicleConsultant, type NamedItem,
} from "@/lib/api/inventory";
import { toast } from "sonner";
import { Compass, LayoutGrid, Ruler } from "lucide-react";

// Sub-components
import { VendorCategoriesTab } from "./components/VendorCategoriesTab";
import { MealPlanTab, PassengerTypesTab, PackageBasesTab } from "./components/DataTabs";
import { VehicleTypesTab, ActivityTab } from "./components/VehicleAndActivityTabs";
import { AgentsTab } from "./components/AgentsTab";
import { AgentFormDrawer } from "./components/AgentFormDrawer";
import { RoadCaptainsTab, VehicleConsultantsTab, PersonFormDrawer } from "./components/PersonTabs";
import { InhouseVehiclesTab } from "./components/InhouseVehiclesTab";
import { GuideStaffInventoryTab } from "./components/GuideStaffInvetoryTab";
import { AirportSectorTab } from "./components/AirportSectorTab";
import { RoomTypesTab } from "./components/RoomTypes";
import { DraggableSimpleList, TabPage } from "./components/UIPrimitives";

import { TABS, TAB_PERMISSIONS, ALL_INVENTORY_SETUP_VIEW_PERMISSIONS, type TabId } from "./types/types";
import { GuideRolesTab } from "./components/GuideRolesTab";

// ── Tab navigation group labels ───────────────────────────────────────────────
const TAB_GROUPS = [
  {
    label: "Inventory",
    ids: ["vendor-categories", "room-types", "vehicle-types", "meal-plan-codes", "units", "product-types", "passenger-types", "package-bases", "activities"],
  },
  {
    label: "People",
    ids: ["guide-roles", "guide-staff", "vehicle-consultants", "agents", "road-captains", "inhouse-vehicles"],
  },
  {
    label: "Airline",
    ids: ["airport-sectors"],
  },
] as const;

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function InventorySetupPage() {
  // Blanket settings admin still works (super_admin, or anyone explicitly
  // granted settings.manage), but each tab below also checks its own
  // granular permission so a role can be scoped to a single tab.
  const canManageAll = usePermission("settings.manage");
  const canViewAll = usePermission("settings.view");
  const tabViewFlags = usePermissions(ALL_INVENTORY_SETUP_VIEW_PERMISSIONS);
  const canManageUnits = usePermission(TAB_PERMISSIONS.units.manage) || canManageAll;
  const canManageProductTypes = usePermission(TAB_PERMISSIONS["product-types"].manage) || canManageAll;

  const visibleTabIds = new Set<TabId>(
    TABS.filter(
      (t) => canViewAll || canManageAll || tabViewFlags[TAB_PERMISSIONS[t.id].view],
    ).map((t) => t.id),
  );
  const firstVisibleTab = TABS.find((t) => visibleTabIds.has(t.id))?.id ?? "vendor-categories";

  const [activeTab, setActiveTabState] = useState<TabId>(firstVisibleTab);
  const setActiveTab = (id: TabId) => {
    if (visibleTabIds.has(id)) setActiveTabState(id);
  };

  // Agent drawer
  const { data: salesPersons = [] } = useSalesPersons();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editAgent, setEditAgent] = useState<InventoryAgent | null>(null);
  const openCreate = useCallback(() => { setEditAgent(null); setDrawerOpen(true); }, []);
  const openEdit = useCallback((a: InventoryAgent) => { setEditAgent(a); setDrawerOpen(true); }, []);
  const closeDrawer = useCallback(() => { setDrawerOpen(false); setEditAgent(null); }, []);

  // Road captain drawer
  const [rcDrawerOpen, setRcDrawerOpen] = useState(false);
  const [editRC, setEditRC] = useState<RoadCaptain | null>(null);
  const openCreateRC = useCallback(() => { setEditRC(null); setRcDrawerOpen(true); }, []);
  const openEditRC = useCallback((rc: RoadCaptain) => { setEditRC(rc); setRcDrawerOpen(true); }, []);
  const closeRcDrawer = useCallback(() => { setRcDrawerOpen(false); setEditRC(null); }, []);

  // Consultant drawer
  const [vcDrawerOpen, setVcDrawerOpen] = useState(false);
  const [editVC, setEditVC] = useState<VehicleConsultant | null>(null);
  const openCreateVC = useCallback(() => { setEditVC(null); setVcDrawerOpen(true); }, []);
  const openEditVC = useCallback((vc: VehicleConsultant) => { setEditVC(vc); setVcDrawerOpen(true); }, []);
  const closeVcDrawer = useCallback(() => { setVcDrawerOpen(false); setEditVC(null); }, []);

  // Simple-list data hooks (room-types removed — handled inside RoomTypesTab)
  const productTypes = useProductTypes();
  const createProd = useCreateProductType();
  const deleteProd = useDeleteProductType();
  const updateProd = useUpdateProductType();

  const units = useUnits();
  const createUnit = useCreateUnit();
  const deleteUnit = useDeleteUnit();
  const updateUnit = useUpdateUnit();

  const guideRoles = useGuideRoles();
  const createGR = useCreateGuideRole();
  const deleteGR = useDeleteGuideRole();
  const updateGR = useUpdateGuideRole();

  const makeReorder = (updateFn: typeof updateProd) => async (ids: string[]) => {
    await Promise.all(ids.map((id, idx) => updateFn.mutateAsync({ id, sortOrder: idx })));
  };

  const renderTab = () => {
    switch (activeTab) {
      case "vendor-categories": return <VendorCategoriesTab />;
      case "room-types": return <RoomTypesTab />;
      case "vehicle-types": return <VehicleTypesTab />;

      case "product-types":
        return (
          <TabPage title="Product Types" description="Define the high-level product categories used in itinerary building.">
            <DraggableSimpleList
              title="Product Types"
              items={productTypes.data ?? []}
              isLoading={productTypes.isLoading}
              emptyIcon={LayoutGrid}
              onCreate={async (n) => { if (!canManageProductTypes) return; await createProd.mutateAsync(n); toast.success("Added"); }}
              onDelete={async (id) => { if (!canManageProductTypes) return; await deleteProd.mutateAsync(id); toast.success("Deleted"); }}
              onReorder={makeReorder(updateProd)}
              addPlaceholder="e.g. Accommodation, Activity…"
              managePermission={TAB_PERMISSIONS["product-types"].manage}
            />
          </TabPage>
        );

      case "meal-plan-codes": return <MealPlanTab />;

      case "units":
        return (
          <TabPage title="Units" description="Define pricing units used in meals and extra services (e.g. Per Person, Per Room, Per Night).">
            <DraggableSimpleList
              title="Units"
              items={units.data ?? []}
              isLoading={units.isLoading}
              emptyIcon={Ruler}
              onCreate={async (n) => { if (!canManageUnits) return; await createUnit.mutateAsync(n); toast.success("Added"); }}
              onDelete={async (id) => { if (!canManageUnits) return; await deleteUnit.mutateAsync(id); toast.success("Deleted"); }}
              onReorder={makeReorder(updateUnit)}
              addPlaceholder="e.g. Per Person, Per Night…"
              managePermission={TAB_PERMISSIONS.units.manage}
            />
          </TabPage>
        );

      case "activities": return <ActivityTab />;
      case "passenger-types": return <PassengerTypesTab />;
      case "package-bases": return <PackageBasesTab />;

      case "guide-roles":
        return <GuideRolesTab />;

      case "guide-staff": return <GuideStaffInventoryTab />;
      case "agents": return <AgentsTab onAdd={openCreate} onEdit={openEdit} />;
      case "road-captains": return <RoadCaptainsTab onAdd={openCreateRC} onEdit={openEditRC} />;
      case "inhouse-vehicles": return <InhouseVehiclesTab />;
      case "vehicle-consultants": return <VehicleConsultantsTab onAdd={openCreateVC} onEdit={openEditVC} />;
      case "airport-sectors": return <AirportSectorTab />;
      default: return null;
    }
  };

  // Page-level gate: allow entry if the user can see at least one tab (either
  // via the blanket settings.view/settings.manage, or a granular tab permission).
  const canViewPage = canViewAll || canManageAll || visibleTabIds.size > 0;

  return canViewPage ? (
    <>
      <div className="min-h-screen">
        <div className="mx-auto py-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Inventory & Vendor Setup
            </h1>
            <p className="text-sm text-slate-400 mt-0.5">
              Section 2.6 · Master reference lists for all modules
            </p>
          </div>

          <div className="flex items-start gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3.5 mb-5">
            <Info className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" strokeWidth={1.75} />
            <p className="text-sm text-slate-500 leading-relaxed">
              Changes here are referenced across M1, M3, and M4 and will reflect system-wide.
              Destination codes and seasons have been moved to their own pages in the sidebar.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200">
              {TAB_GROUPS.map((group, gi) => {
                const groupTabs = TABS.filter(
                  (t) => (group.ids as readonly string[]).includes(t.id) && visibleTabIds.has(t.id),
                );
                if (groupTabs.length === 0) return null;
                return (
                  <div key={group.label}>
                    <div className="px-5 pt-3 pb-1">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        {group.label}
                      </span>
                    </div>
                    <div className="flex overflow-x-auto px-3 pb-0" style={{ scrollbarWidth: "none" }}>
                      {groupTabs.map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setActiveTab(tab.id)}
                          className={cn(
                            "px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors relative shrink-0 rounded-t-lg",
                            activeTab === tab.id
                              ? "text-slate-900 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-slate-900 after:rounded-full"
                              : "text-slate-400 hover:text-slate-600",
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    {gi < TAB_GROUPS.length - 1 && <div className="border-b border-slate-100 mx-5" />}
                  </div>
                );
              })}
            </div>

            <div className="p-6">
              {visibleTabIds.has(activeTab) ? renderTab() : null}
            </div>
          </div>
        </div>
      </div>

      <AgentFormDrawer open={drawerOpen} onClose={closeDrawer} initial={editAgent} salesPersons={salesPersons} />
      <PersonFormDrawer open={rcDrawerOpen} onClose={closeRcDrawer} type="road-captain" initial={editRC} />
      <PersonFormDrawer open={vcDrawerOpen} onClose={closeVcDrawer} type="vehicle-consultant" initial={editVC} />
    </>
  ) : (
    <div className="flex min-h-[60vh] items-center justify-center p-8">
      <AccessDeniedFallback mode="inline" action="view inventory setup" />
    </div>
  );
}