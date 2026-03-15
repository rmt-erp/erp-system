"use client";

import { memo } from "react";
import { Brand } from "../types";
import { BrandCard } from "./BrandCard";

type BrandListProps = {
  brands: Brand[];
  selectedId?: string;
  editingId?: string;
  onSelect: (id: string) => void;
};

export const BrandList = memo(function BrandList({
  brands,
  selectedId,
  editingId,
  onSelect,
}: BrandListProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {brands.map((brand) => (
        <BrandCard
          key={brand.id}
          brand={brand}
          isSelected={selectedId === brand.id}
          isEditing={editingId === brand.id}
          isViewOnly={selectedId === brand.id && !brand.isActive}
          onClick={() => onSelect(brand.id)}
        />
      ))}
    </div>
  );
});
