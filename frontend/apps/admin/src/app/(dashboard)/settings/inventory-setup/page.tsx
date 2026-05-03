"use client";

import React, { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { usePermission } from "@/hooks/use-permission";
import { Info } from "lucide-react";
import {
  useRoomTypes, useCreateRoomType, useDeleteRoomType, useUpdateRoomType,
  useProductTypes, useCreateProductType, useDeleteProductType, useUpdateProductType,
  useUnits, useCreateUnit, useDeleteUnit, useUpdateUnit,
  useGuideRoles, useCreateGuideRole, useDeleteGuideRole, useUpdateGuideRole,
  useSalesPersons,
  type InventoryAgent, type RoadCaptain, type VehicleConsultant, type NamedItem,
} from "@/lib/api/inventory";
import { toast } from "sonner";
import { Bed, Compass, Package, LayoutGrid, Ruler, BookOpen, Tag } from "lucide-react";

// Sub-components
import { VendorCategoriesTab } from "./components/VendorCategoriesTab";
import { MealPlanTab, PassengerTypesTab, PackageBasesTab } from "./components/DataTabs";
import { VehicleTypesTab, ActivityTab } from "./components/VehicleAndActivityTabs";
import { AgentsTab } from "./components/AgentsTab";
import { AgentFormDrawer } from "./components/AgentFormDrawer";
import { RoadCaptainsTab, VehicleConsultantsTab, PersonFormDrawer } from "./components/PersonTabs";
import { GuideStaffInventoryTab } from "./components/GuideStaffInvetoryTab";
import { AirportTaxTab, FuelSurchargeTab } from "./components/AirportTaxAndFuelSurchargeTab";
import { DraggableSimpleList, TabPage } from "./components/UIPrimitives";

import { TABS, type TabId } from "./types/types";

// ── Tab navigation group labels ───────────────────────────────────────────────
const TAB_GROUPS = [
  {
    label: "Inventory",
    ids: ["vendor-categories", "room-types", "vehicle-types", "meal-plan-codes", "units", "product-types", "passenger-types", "package-bases", "activities"],
  },
  {
    label: "People",
    ids: ["guide-roles", "guide-staff", "vehicle-consultants", "agents", "road-captains"],
  },
  {
    label: "Airline",
    ids: ["airport-taxes", "fuel-surcharges"],
  },
] as const;

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function InventorySetupPage() {
  const canManage = usePermission("settings.manage");
  const [activeTab, setActiveTab] = useState<TabId>("vendor-categories");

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

  // Simple-list data hooks
  const roomTypes = useRoomTypes();
  const createRT = useCreateRoomType();
  const deleteRT = useDeleteRoomType();
  const updateRT = useUpdateRoomType();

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

  const makeReorder = (updateFn: typeof updateRT) => async (ids: string[]) => {
    await Promise.all(ids.map((id, idx) => updateFn.mutateAsync({ id, sortOrder: idx })));
  };

  const renderTab = () => {
    switch (activeTab) {
      case "vendor-categories": return <VendorCategoriesTab />;

      case "room-types":
        return (
          <TabPage title="Room Types" description="Define room configurations used across accommodation services.">
            <DraggableSimpleList
              title="Room Types"
              items={roomTypes.data ?? []}
              isLoading={roomTypes.isLoading}
              emptyIcon={Bed}
              onCreate={async (n) => { if (!canManage) return; await createRT.mutateAsync(n); toast.success("Added"); }}
              onDelete={async (id) => { if (!canManage) return; await deleteRT.mutateAsync(id); toast.success("Deleted"); }}
              onReorder={makeReorder(updateRT)}
              addPlaceholder="e.g. Deluxe Double, Twin Sharing…"
            />
          </TabPage>
        );

      case "vehicle-types": return <VehicleTypesTab />;

      case "product-types":
        return (
          <TabPage title="Product Types" description="Define the high-level product categories used in itinerary building.">
            <DraggableSimpleList
              title="Product Types"
              items={productTypes.data ?? []}
              isLoading={productTypes.isLoading}
              emptyIcon={LayoutGrid}
              onCreate={async (n) => { if (!canManage) return; await createProd.mutateAsync(n); toast.success("Added"); }}
              onDelete={async (id) => { if (!canManage) return; await deleteProd.mutateAsync(id); toast.success("Deleted"); }}
              onReorder={makeReorder(updateProd)}
              addPlaceholder="e.g. Accommodation, Activity…"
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
              onCreate={async (n) => { if (!canManage) return; await createUnit.mutateAsync(n); toast.success("Added"); }}
              onDelete={async (id) => { if (!canManage) return; await deleteUnit.mutateAsync(id); toast.success("Deleted"); }}
              onReorder={makeReorder(updateUnit)}
              addPlaceholder="e.g. Per Person, Per Night…"
            />
          </TabPage>
        );

      case "activities": return <ActivityTab />;
      case "passenger-types": return <PassengerTypesTab />;
      case "package-bases": return <PackageBasesTab />;

      case "guide-roles":
        return (
          <TabPage title="Guide Roles" description="Define roles that guides can hold — e.g. Lead Guide, Assistant Guide, Trekking Guide.">
            <DraggableSimpleList
              title="Guide Roles"
              items={guideRoles.data ?? []}
              isLoading={guideRoles.isLoading}
              emptyIcon={Compass}
              onCreate={async (n) => { if (!canManage) return; await createGR.mutateAsync(n); toast.success("Added"); }}
              onDelete={async (id) => { if (!canManage) return; await deleteGR.mutateAsync(id); toast.success("Deleted"); }}
              onReorder={makeReorder(updateGR)}
              addPlaceholder="e.g. Lead Guide, Trekking Guide…"
            />
          </TabPage>
        );

      case "guide-staff": return <GuideStaffInventoryTab />;
      case "agents": return <AgentsTab onAdd={openCreate} onEdit={openEdit} />;
      case "road-captains": return <RoadCaptainsTab onAdd={openCreateRC} onEdit={openEditRC} />;
      case "vehicle-consultants": return <VehicleConsultantsTab onAdd={openCreateVC} onEdit={openEditVC} />;
      case "airport-taxes": return <AirportTaxTab />;
      case "fuel-surcharges": return <FuelSurchargeTab />;
      default: return null;
    }
  };

  return (
    <Can
      permissions={["settings.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view inventory setup" />
        </div>
      }
    >
      <div className="min-h-screen">
        <div className="mx-auto py-8">

          {/* Page header */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Inventory & Vendor Setup
            </h1>
            <p className="text-sm text-slate-400 mt-0.5">
              Section 2.6 · Master reference lists for all modules
            </p>
          </div>

          {/* Info banner */}
          <div className="flex items-start gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3.5 mb-5">
            <Info className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" strokeWidth={1.75} />
            <p className="text-sm text-slate-500 leading-relaxed">
              Changes here are referenced across M1, M3, and M4 and will reflect system-wide.
              Destination codes and seasons have been moved to their own pages in the sidebar.
            </p>
          </div>

          {/* Main card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">

            {/* Tab navigation */}
            <div className="border-b border-slate-200">
              {TAB_GROUPS.map((group, gi) => (
                <div key={group.label}>
                  {/* Group label */}
                  <div className="px-5 pt-3 pb-1">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      {group.label}
                    </span>
                  </div>
                  {/* Tabs row */}
                  <div className="flex overflow-x-auto px-3 pb-0" style={{ scrollbarWidth: "none" }}>
                    {TABS.filter((t) => (group.ids as readonly string[]).includes(t.id)).map((tab) => (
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
              ))}
            </div>

            {/* Tab content */}
            <div className="p-6">
              {renderTab()}
            </div>
          </div>
        </div>
      </div>

      {/* Drawers */}
      <AgentFormDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        initial={editAgent}
        salesPersons={salesPersons}
      />
      <PersonFormDrawer
        open={rcDrawerOpen}
        onClose={closeRcDrawer}
        type="road-captain"
        initial={editRC}
      />
      <PersonFormDrawer
        open={vcDrawerOpen}
        onClose={closeVcDrawer}
        type="vehicle-consultant"
        initial={editVC}
      />
    </Can>
  );
}