"use client";

import React, { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import type { ExtraSaleServiceItem } from "@/lib/api/extraSalesApi";
// The SAME three modals the itinerary day accordion opens from its "Add item" button — reused as they are,
// so the Service type field looks and searches exactly like the itinerary does.
import {
  TypePickerModal,
  ItemSearchModal,
} from "../../itinerary/plan/[id]/components/Modals";
import { GlobalItemSearchModal } from "../../itinerary/plan/[id]/components/GlobalItemSearchModal";
import { fetchInventoryRoomTypes } from "../../itinerary/plan/[id]/components/planHelpers";
import {
  TYPE_META,
  type AddItemType,
  type InventoryRoomType,
  type SelectOption,
} from "../../itinerary/plan/[id]/components/types";

/**
 * Service type field: "Add service" opens the itinerary's Add-item modal (pick a type, then search / pick the
 * item, or use the search icon to look through everything). Every pick is added to the list below; the user can
 * add as many as they need and remove any of them.
 */
export function ServiceItemsPicker({
  items,
  onChange,
  groupSize,
}: {
  items: ExtraSaleServiceItem[];
  onChange: (next: ExtraSaleServiceItem[]) => void;
  groupSize: number;
}) {
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [addingType, setAddingType] = useState<AddItemType | null>(null);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [roomTypes, setRoomTypes] = useState<InventoryRoomType[]>([]);

  // Room types are only needed by the hotel search; load them once, the first time a modal opens.
  const modalOpen = showTypePicker || addingType !== null || showGlobalSearch;
  const [roomTypesLoaded, setRoomTypesLoaded] = useState(false);
  useEffect(() => {
    if (!modalOpen || roomTypesLoaded) return;
    setRoomTypesLoaded(true);
    fetchInventoryRoomTypes().then(setRoomTypes).catch(() => setRoomTypes([]));
  }, [modalOpen, roomTypesLoaded]);

  const handleSelected = (opt: SelectOption, type: AddItemType) => {
    setAddingType(null);
    setShowGlobalSearch(false);
    const key = `${type}:${opt.id}`;
    if (items.some((i) => i.key === key)) return; // already added
    onChange([
      ...items,
      {
        id: opt.id,
        key,
        name: opt.label,
        category: TYPE_META[type]?.label ?? type,
        type,
        subtitle: opt.subtitle ?? null,
      },
    ]);
  };

  return (
    <div>
      {items.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {items.map((it) => {
            const meta = TYPE_META[(it.type as AddItemType) ?? "hotel"];
            return (
              <li
                key={String(it.key ?? it.id ?? it.name)}
                className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2"
              >
                <span
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold"
                  style={{ background: meta?.bg ?? "#F1F5F9", color: meta?.text ?? "#334155" }}
                >
                  {it.category ?? "Service"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{it.name}</span>
                  {typeof it.subtitle === "string" && it.subtitle && (
                    <span className="block truncate text-[11px] text-slate-500">{it.subtitle}</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(items.filter((x) => x !== it))}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Remove ${it.name}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setShowTypePicker(true)}
        className="inline-flex items-center gap-2 rounded-lg border-[1.5px] border-dashed border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-400 transition-colors hover:border-orange-400 hover:text-orange-500"
      >
        <Plus size={14} /> {items.length === 0 ? "Add service" : "Add another service"}
      </button>

      {showTypePicker && (
        <TypePickerModal
          onSelect={(t) => {
            setAddingType(t);
            setShowTypePicker(false);
          }}
          onClose={() => setShowTypePicker(false)}
          onSearch={() => {
            setShowTypePicker(false);
            setShowGlobalSearch(true);
          }}
        />
      )}
      {showGlobalSearch && (
        <GlobalItemSearchModal
          onSelect={(opt, t) => handleSelected(opt, t)}
          onBack={() => {
            setShowGlobalSearch(false);
            setShowTypePicker(true);
          }}
          onClose={() => setShowGlobalSearch(false)}
          gitFitType="FIT"
          hasAgent={false}
          groupSize={Math.max(1, groupSize)}
          inventoryRoomTypes={roomTypes}
          selectedAgentIds={[]}
        />
      )}
      {addingType && (
        <ItemSearchModal
          type={addingType}
          onSelect={(opt) => handleSelected(opt, addingType)}
          onBack={() => {
            setAddingType(null);
            setShowTypePicker(true);
          }}
          onClose={() => setAddingType(null)}
          gitFitType="FIT"
          hasAgent={false}
          groupSize={Math.max(1, groupSize)}
          inventoryRoomTypes={roomTypes}
          selectedAgentIds={[]}
        />
      )}
    </div>
  );
}