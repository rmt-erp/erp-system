"use client";

/**
 * AdditionalCurrencySettings
 * Wraps the whole section in Can permission="settings.manage"
 * — view-only users never see it.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { currencyApi, type CurrencySettingDto } from "@/lib/api/currencyApi";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";

export function AdditionalCurrencySettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ["settings", "currency-additional-settings"],
    queryFn: currencyApi.getSettings,
  });

  const updateSettingsMutation = useMutation({
    mutationFn: currencyApi.updateSettings,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["settings", "currency-additional-settings"],
      });
      toast({ title: "Currency settings saved" });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to save currency settings",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const settings: CurrencySettingDto | undefined = settingsQuery.data;
  // Controls are always disabled while loading or saving
  const disabled = settingsQuery.isLoading || updateSettingsMutation.isPending;

  return (
    // Only settings.manage users can see or interact with these settings
    <Can permissions={["settings.manage", "currency.manage"]}>
      <section className="px-4 py-3 surface-panel">
        <p className="mb-3 text-sm font-semibold text-foreground">
          Additional Currency Settings
        </p>
        <div className="space-y-3 text-xs text-muted-foreground">
          {/* Per-Budget Rate Freeze */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 border rounded-lg border-border/70 bg-muted/20">
            <div className="min-w-[240px] flex-1">
              <p className="text-sm font-medium text-foreground">
                Per-Budget Rate Freeze
              </p>
              <p className="mt-0.5">
                When a trip budget is approved in M4, the exchange rate is
                frozen for that specific budget. Even if a mid-year override
                happens later, this budget keeps its approved rate.
              </p>
            </div>
            <Switch
              checked={settings?.perBudgetRateFreeze ?? true}
              onCheckedChange={(checked) =>
                updateSettingsMutation.mutate({ perBudgetRateFreeze: checked })
              }
              disabled={disabled}
              aria-label="Toggle per-budget exchange-rate freeze"
            />
          </div>

          {/* Invoice Display Currency */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 border rounded-lg border-border/70 bg-muted/20">
            <div className="min-w-[240px] flex-1">
              <p className="text-sm font-medium text-foreground">
                Invoice Display Currency
              </p>
              <p className="mt-0.5">
                Set per-customer in M2 CRM by default. Domestic invoices use NPR
                unless a customer-level override is applied.
              </p>
            </div>
            <Select
              value={settings?.invoiceDisplayCurrency ?? "per_customer_m2"}
              onValueChange={(value) =>
                updateSettingsMutation.mutate({
                  invoiceDisplayCurrency:
                    value as CurrencySettingDto["invoiceDisplayCurrency"],
                })
              }
              disabled={disabled}
            >
              <SelectTrigger
                size="sm"
                className="w-[280px] max-w-full bg-background"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="per_customer_m2">
                  Per-customer setting (M2 CRM)
                </SelectItem>
                <SelectItem value="default_npr_domestic">
                  Default NPR for domestic invoices
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>
    </Can>
  );
}
