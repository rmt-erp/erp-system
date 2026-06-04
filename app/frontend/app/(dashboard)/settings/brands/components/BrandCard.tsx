import { Brand } from "../types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

interface BrandCardProps {
  brand: Brand;
  isSelected: boolean;
  isEditing: boolean;
  isViewOnly?: boolean;
  onClick: () => void;
}

export function BrandCard({
  brand,
  isSelected,
  isEditing,
  isViewOnly = false,
  onClick,
}: BrandCardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left rounded-xl border-2 p-4 transition-all duration-200",
        isSelected
          ? "border-primary bg-card shadow-md"
          : "border-border bg-card hover:border-ring/40 hover:shadow-sm",
      )}
    >
      {/* Logo / Monogram */}
      <div
        className="w-12 h-12 rounded-lg flex items-center justify-center mb-3"
        style={{ backgroundColor: brand.brandColor }}
      >
        {brand.logoUrl ? (
          <img
            src={brand.logoUrl}
            alt={brand.shortCode}
            className="object-scale-down w-full h-full"
          />
        ) : (
          <span className="text-white text-sm font-bold tracking-wide">
            {brand.shortCode}
          </span>
        )}
      </div>

      <p className="font-semibold text-foreground text-sm leading-tight">
        {brand.name}
      </p>
      <p className="text-xs text-muted-foreground mt-0.5">
        Prefix: <span className="font-mono">{brand.invoicePrefix}</span>
      </p>

      <div className="flex items-center justify-between mt-3">
        <Badge
          variant="outline"
          className={cn(
            "text-xs px-2 py-0",
            brand.isActive
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-border bg-muted text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "inline-block w-1.5 h-1.5 rounded-full mr-1.5",
              brand.isActive ? "bg-emerald-500" : "bg-muted-foreground",
            )}
          />
          {brand.isActive ? "active" : "inactive"}
        </Badge>

        {isViewOnly ? (
          <span className="text-xs text-muted-foreground font-medium">
            ● View
          </span>
        ) : isEditing ? (
          <span className="text-xs text-primary font-medium">● Editing</span>
        ) : null}
      </div>
    </button>
  );
}
