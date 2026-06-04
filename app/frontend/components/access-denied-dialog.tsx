"use client";

/**
 * AccessDeniedFallback
 *
 * A reusable, self-contained fallback for <Can fallback={...}>.
 * Works in two modes:
 *
 *  1. DIALOG MODE (default)
 *     Renders a modal dialog — ideal as a fallback inside components that
 *     are themselves dialog-based (e.g. BankAccountDialog, UserDialog).
 *
 *       <Can
 *         permission="settings.manage"
 *         fallback={
 *           <AccessDeniedFallback
 *             open={open}
 *             onClose={onClose}
 *             action="manage bank accounts"
 *           />
 *         }
 *       >
 *
 *  2. INLINE MODE  (mode="inline")
 *     Renders an inline card — ideal as a fallback for page sections,
 *     settings panels, or any non-dialog content area.
 *
 *       <Can
 *         permission="settings.manage"
 *         fallback={
 *           <AccessDeniedFallback
 *             mode="inline"
 *             action="manage bank accounts"
 *           />
 *         }
 *       >
 */

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ShieldOff } from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Shared props ─────────────────────────────────────────────────────────────

interface BaseProps {
  /**
   * Human-readable description of what the user tried to do.
   * Rendered as: "You don't have permission to {action}."
   * Falls back to a generic message when omitted.
   *
   * @example "manage bank accounts"
   * @example "delete invoices"
   * @example "view payroll data"
   */
  action?: string;

  /**
   * Who to contact. Shown as: "Contact {contact} to request access."
   * @default "your administrator"
   */
  contact?: string;
}

// ─── Dialog mode ──────────────────────────────────────────────────────────────

interface DialogModeProps extends BaseProps {
  mode?: "dialog";
  /** Whether the dialog is open. Required in dialog mode. */
  open: boolean;
  /** Called when the user dismisses the dialog. Required in dialog mode. */
  onClose: () => void;
}

// ─── Inline mode ─────────────────────────────────────────────────────────────

interface InlineModeProps extends BaseProps {
  mode: "inline";
  /** Extra class names for the wrapper card. */
  className?: string;
  open?: never;
  onClose?: never;
}

type AccessDeniedFallbackProps = DialogModeProps | InlineModeProps;

// ─── Shared visual body ───────────────────────────────────────────────────────

function AccessDeniedBody({
  action,
  contact = "your administrator",
}: BaseProps) {
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted">
        <ShieldOff className="size-5 text-muted-foreground" />
      </span>
      <div className="grid gap-1">
        <p className="text-sm font-medium text-foreground">
          Permission required
        </p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {action
            ? `You don't have permission to ${action}.`
            : "You don't have permission to perform this action."}
          <br />
          Contact {contact} to request access.
        </p>
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function AccessDeniedFallback(props: AccessDeniedFallbackProps) {
  const { mode = "dialog", action, contact } = props;

  // ── Dialog mode ────────────────────────────────────────────────────────────
  if (mode === "dialog") {
    const { open, onClose } = props as DialogModeProps;
    return (
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Access Restricted
            </DialogTitle>
            <DialogDescription className="sr-only">
              You do not have the required permission to perform this action.
            </DialogDescription>
          </DialogHeader>

          <AccessDeniedBody action={action} contact={contact} />

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={onClose}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  // ── Inline mode ────────────────────────────────────────────────────────────
  const { className } = props as InlineModeProps;
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-muted/40 px-6 py-4",
        className,
      )}
      role="alert"
      aria-label="Access restricted"
    >
      <AccessDeniedBody action={action} contact={contact} />
    </div>
  );
}
