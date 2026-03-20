"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Settings2 } from "lucide-react";

import { FiscalSetting } from "@travel-erp/types";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";
import { fiscalSettingApi } from "@/lib/api/clientApi";

interface CalendarConfigProps {
  isFyClosed?: boolean;
}

export function CalendarConfig({ isFyClosed = false }: CalendarConfigProps) {
  const { toast } = useToast();
  const qc = useQueryClient();

  // ── Data ───────────────────────────────────────────────────────
  const { data: serverSettings, isLoading } = useQuery({
    queryKey: ["fiscal-settings"],
    queryFn: fiscalSettingApi.get,
  });

  const [local, setLocal] = useState<FiscalSetting | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (serverSettings && !local) setLocal(serverSettings);
  }, [serverSettings, local]);

  // ── Mutation ───────────────────────────────────────────────────
  const updateSettings = useMutation({
    mutationFn: (dto: Partial<FiscalSetting>) => {
      const { id, defaultFiscalYearId, ...rest } = dto as FiscalSetting;
      return fiscalSettingApi.update(rest);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fiscal-settings"] });
      toast({ title: "Settings saved" });
      setDirty(false);
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to save settings",
        description: e.message,
        variant: "destructive",
      }),
  });

  // ── Derived state ──────────────────────────────────────────────
  const settings = local ?? serverSettings ?? null;

  const handleToggle = (key: keyof FiscalSetting, value: boolean) => {
    if (!settings) return;
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description:
          "Calendar configuration is read-only for a closed fiscal year.",
      });
      return;
    }
    setLocal({ ...settings, [key]: value } as FiscalSetting);
    setDirty(true);
  };

  const toggleItems: {
    key: keyof FiscalSetting;
    label: string;
    description: string;
  }[] = [
    {
      key: "lockPreviousPeriods",
      label: "Auto-lock past periods",
      description:
        "Automatically lock accounting periods after their end date passes",
    },
    {
      key: "rolloverBalances",
      label: "Year-end rollover",
      description: "Carry forward outstanding receivables and payables",
    },
    {
      key: "autoCreateNextFiscalYear",
      label: "Auto-create next FY",
      description:
        "Automatically plan the next fiscal year when current closes",
    },
    {
      key: "allowBackdatedTransactions",
      label: "Allow backdated entries",
      description: "Permit journal entries in already-closed periods",
    },
    {
      key: "autoActivateFiscalYear",
      label: "Auto-activate FY",
      description: "Activate newly created fiscal year automatically",
    },
  ];

  // ── Render ─────────────────────────────────────────────────────
  return (
    <section className="rounded-xl border bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b bg-muted px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-500/10">
            <Settings2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Calendar configuration</h2>
            <p className="text-[11px] text-muted-foreground">
              System behaviour and automation rules · DD-MM-YYYY format
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isFyClosed && (
            <span className="rounded-md border border-red-500/20 bg-red-500/10 px-2 py-1 text-[10px] font-medium text-red-700 dark:text-red-300">
              FY closed: read-only
            </span>
          )}
          {dirty && !isFyClosed && (
            <Can permissions={["fiscalYear.manage", "settings.manage"]}>
              <Button
                size="sm"
                onClick={() => settings && updateSettings.mutate(settings)}
                disabled={updateSettings.isPending}
                className="h-8 text-xs"
              >
                {updateSettings.isPending && (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                )}
                Save changes
              </Button>
            </Can>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-2">
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : !settings ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No fiscal settings found. Create a fiscal year first.
          </p>
        ) : (
          <div className="divide-y">
            {toggleItems.map((item) => (
              <ToggleRow
                key={item.key}
                label={item.label}
                description={item.description}
                checked={settings[item.key] as boolean}
                onChange={(v) => handleToggle(item.key, v)}
                disabled={isFyClosed}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Toggle row ─────────────────────────────────────────────────────
function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg px-4 py-3.5 transition-colors hover:bg-muted/30">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
      {/* Toggle is hidden for users without settings.manage */}
      <Can permissions={["fiscalYear.manage", "settings.manage"]}>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-disabled={disabled}
          onClick={() => onChange(!checked)}
          disabled={disabled}
          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 ${
            disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
          } ${checked ? "bg-emerald-500" : "bg-muted"}`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-card shadow-lg ring-0 transition-transform duration-200 ${
              checked ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </Can>
    </div>
  );
}
