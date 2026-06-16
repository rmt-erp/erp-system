"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Info, Trash2, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ConfirmVariant = "warning" | "danger" | "info" | "default";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const VARIANT_CONFIG: Record<
  ConfirmVariant,
  {
    icon: React.ReactNode;
    iconBg: string;
    confirmClass: string;
  }
> = {
  danger: {
    icon: <Trash2 className="size-4" />,
    iconBg: "bg-destructive/10 text-destructive",
    confirmClass:
      "bg-destructive text-destructive-foreground hover:bg-destructive/90",
  },
  warning: {
    icon: <AlertTriangle className="size-4" />,
    iconBg: "bg-amber-500/10 text-amber-600",
    confirmClass: "bg-amber-500 text-white hover:bg-amber-600",
  },
  info: {
    icon: <Info className="size-4" />,
    iconBg: "bg-blue-500/10 text-blue-600",
    confirmClass: "",
  },
  default: {
    icon: <HelpCircle className="size-4" />,
    iconBg: "bg-muted text-muted-foreground",
    confirmClass: "",
  },
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const config = VARIANT_CONFIG[variant];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                config.iconBg,
              )}
            >
              {config.icon}
            </span>
            <div className="grid gap-1">
              <DialogTitle className="text-sm font-semibold leading-snug">
                {title}
              </DialogTitle>
              {description && (
                <DialogDescription className="text-xs text-muted-foreground">
                  {description}
                </DialogDescription>
              )}
            </div>
          </div>
        </DialogHeader>

        <DialogFooter className="mt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={isLoading}
          >
            {cancelLabel}
          </Button>
          <Button
            size="sm"
            className={config.confirmClass || undefined}
            onClick={onConfirm}
            disabled={isLoading}
          >
            {isLoading ? "Please wait..." : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
