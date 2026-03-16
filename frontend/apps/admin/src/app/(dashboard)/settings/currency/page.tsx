"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { fiscalYearApi } from "@/lib/api/clientApi";
import {
    currencyApi,
    exchangeRateApi,
    exchangeRateChangeLogApi,
    type CurrencyDto,
    type ExchangeRateChangeLogDto,
} from "@/lib/api/currencyApi";
import { cn } from "@/lib/utils";
import { Download, Info, Plus } from "lucide-react";
import {
    AddCurrencyDialog,
    type AddCurrencyForm,
} from "./components/AddCurrencyDialog";
import { AdditionalCurrencySettings } from "./components/AdditionalCurrencySettings";
import { CurrencyTable } from "./components/CurrencyTable";
import { type CurrencyTableRow } from "./components/CurrencyRow";
import { ExchangeRateDialog } from "./components/ExchangeRateDialog";
import {
    ExchangeRateHistoryDialog,
    type RateHistoryItem,
} from "./components/ExchangeRateHistoryDialog";

const EMPTY_ADD_FORM: AddCurrencyForm = {
    name: "",
    code: "",
    isBase: false,
    initialRateToNpr: "",
};

function toFiscalYearLabel(start: string, end: string): string {
    const startYear = new Date(start).getFullYear();
    const endYearRaw = new Date(end).getFullYear();
    const endYear = String(endYearRaw <= startYear ? startYear + 1 : endYearRaw).slice(-2);
    return `FY ${startYear}/${endYear}`;
}

function formatRate(value: unknown): string {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return "-";
    return parsed.toFixed(4);
}

function formatLogDateTime(value: string): string {
    const when = new Date(value);
    if (Number.isNaN(when.getTime())) return "-";

    const date = when.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
    const time = when.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });

    return `${date} | ${time}`;
}

function getLogType(entry: ExchangeRateChangeLogDto): "FY SET" | "MID-YEAR" {
    if (entry.type === "mid_year") return "MID-YEAR";
    if (entry.type === "fy_set") return "FY SET";
    return Number.isFinite(Number(entry.previousRate)) ? "MID-YEAR" : "FY SET";
}

function formatOldRateForLog(entry: ExchangeRateChangeLogDto): string {
    const previous = Number(entry.previousRate);
    const next = Number(entry.newRate);

    if (Number.isFinite(previous) && Number.isFinite(next) && previous === next) {
        return "-";
    }

    return formatRate(entry.previousRate);
}

export default function CurrencyPage() {
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const canManage = true;

    const [selectedFiscalYearId, setSelectedFiscalYearId] = useState("");
    const [isAddOpen, setAddOpen] = useState(false);
    const [addForm, setAddForm] = useState<AddCurrencyForm>(EMPTY_ADD_FORM);

    const [editingRow, setEditingRow] = useState<CurrencyTableRow | null>(null);
    const [rateToNpr, setRateToNpr] = useState("");
    const [overrideReason, setOverrideReason] = useState("");

    const [historyRow, setHistoryRow] = useState<CurrencyTableRow | null>(null);
    const [showFullLog, setShowFullLog] = useState(false);

    const fiscalYearsQuery = useQuery({
        queryKey: ["settings", "fiscal-years"],
        queryFn: fiscalYearApi.getAll,
    });

    const fiscalYears = useMemo(() => {
        const list = fiscalYearsQuery.data ?? [];
        return list
            .map((fy) => ({
                id: fy.id,
                label: toFiscalYearLabel(fy.startDateAd, fy.endDateAd),
                isActive: Boolean(fy.isActive),
                isClosed: Boolean(fy.isClosed),
                start: fy.startDateAd,
            }))
            .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
    }, [fiscalYearsQuery.data]);

    const activeFiscalYearId = useMemo(
        () => fiscalYears.find((fy) => fy.isActive)?.id ?? fiscalYears[0]?.id ?? "",
        [fiscalYears],
    );

    const effectiveFiscalYearId = selectedFiscalYearId || activeFiscalYearId;

    const currenciesQuery = useQuery({
        queryKey: ["settings", "currencies", effectiveFiscalYearId],
        queryFn: () => currencyApi.getByFiscalYear(effectiveFiscalYearId || undefined),
        enabled: fiscalYearsQuery.isSuccess,
    });

    const previousFiscalYearId = useMemo(() => {
        if (!effectiveFiscalYearId || fiscalYears.length === 0) return "";
        const index = fiscalYears.findIndex((fy) => fy.id === effectiveFiscalYearId);
        if (index < 0 || index + 1 >= fiscalYears.length) return "";
        return fiscalYears[index + 1].id;
    }, [fiscalYears, effectiveFiscalYearId]);

    const selectedFiscalYearLabel = useMemo(
        () => fiscalYears.find((fy) => fy.id === effectiveFiscalYearId)?.label ?? "-",
        [fiscalYears, effectiveFiscalYearId],
    );

    const selectedFiscalYearMeta = useMemo(
        () => fiscalYears.find((fy) => fy.id === effectiveFiscalYearId),
        [fiscalYears, effectiveFiscalYearId],
    );

    const fiscalYearMode = useMemo<"closed" | "active" | "planning">(() => {
        if (selectedFiscalYearMeta?.isClosed) return "closed";
        if (selectedFiscalYearMeta?.isActive) return "active";
        return "planning";
    }, [selectedFiscalYearMeta]);

    const canAddCurrency = canManage && fiscalYearMode !== "closed";
    const canEditRates = canManage && fiscalYearMode !== "closed";
    const canToggleCurrencyStatus = canManage && fiscalYearMode !== "closed";
    const requiresOverrideReason = fiscalYearMode === "active";
    const fiscalYearModeTone =
        fiscalYearMode === "closed"
            ? "border-destructive/25 bg-destructive/10"
            : fiscalYearMode === "active"
                ? "border-amber-500/25 bg-amber-500/10"
                : "border-emerald-500/25 bg-emerald-500/10";

    const exchangeRatesQuery = useQuery({
        queryKey: ["settings", "exchange-rates", effectiveFiscalYearId],
        queryFn: () => exchangeRateApi.getByFiscalYear(effectiveFiscalYearId),
        enabled: Boolean(effectiveFiscalYearId),
    });

    const previousExchangeRatesQuery = useQuery({
        queryKey: ["settings", "exchange-rates", previousFiscalYearId],
        queryFn: () => exchangeRateApi.getByFiscalYear(previousFiscalYearId),
        enabled: Boolean(previousFiscalYearId),
    });

    const historyQuery = useQuery({
        queryKey: ["settings", "currency-history", historyRow?.id, effectiveFiscalYearId],
        queryFn: () => exchangeRateChangeLogApi.getHistory(historyRow!.id, effectiveFiscalYearId),
        enabled: Boolean(historyRow?.id && effectiveFiscalYearId),
    });

    const logsQuery = useQuery({
        queryKey: ["settings", "exchange-rate-change-logs", effectiveFiscalYearId],
        queryFn: () =>
            exchangeRateChangeLogApi.getAll(
                effectiveFiscalYearId ? { fiscalYearId: effectiveFiscalYearId } : undefined,
            ),
        enabled: Boolean(effectiveFiscalYearId),
    });

    const rows = useMemo<CurrencyTableRow[]>(() => {
        const currencies = currenciesQuery.data ?? [];
        const currentRates = exchangeRatesQuery.data ?? [];
        const previousRates = previousExchangeRatesQuery.data ?? [];

        const currentByCurrency = new Map(currentRates.map((rate) => [rate.currencyId, rate]));
        const previousByCurrency = new Map(previousRates.map((rate) => [rate.currencyId, rate]));

        return currencies
            .filter((currency) => !currency.isBase)
            .map((currency) => {
                const current = currentByCurrency.get(currency.id);
                const previous = previousByCurrency.get(currency.id);

                return {
                    id: currency.id,
                    name: currency.name,
                    code: currency.code,
                    isActive: currency.isActive,
                    isBase: currency.isBase,
                    exchangeRateId: current?.id,
                    currentRate: current?.rateToNpr,
                    previousRate: previous?.rateToNpr,
                };
            })
            .sort((a, b) => a.code.localeCompare(b.code));
    }, [currenciesQuery.data, exchangeRatesQuery.data, previousExchangeRatesQuery.data]);

    const logsByCurrencyId = useMemo(() => {
        const grouped = new Map<string, ExchangeRateChangeLogDto[]>();

        for (const entry of logsQuery.data ?? []) {
            const list = grouped.get(entry.currencyId) ?? [];
            list.push(entry);
            grouped.set(entry.currencyId, list);
        }

        for (const [currencyId, list] of grouped) {
            grouped.set(
                currencyId,
                [...list].sort(
                    (a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime(),
                ),
            );
        }

        return grouped;
    }, [logsQuery.data]);

    const allLogRows = useMemo(
        () =>
            [...(logsQuery.data ?? [])].sort(
                (a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime(),
            ),
        [logsQuery.data],
    );

    const currencyById = useMemo(
        () => new Map((currenciesQuery.data ?? []).map((currency: CurrencyDto) => [currency.id, currency])),
        [currenciesQuery.data],
    );

    const baseCurrencyCode = useMemo(
        () => rows.find((row) => row.isBase)?.code ?? "NPR",
        [rows],
    );

    const invalidateCurrencyData = useCallback(async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["settings", "currencies"] }),
            queryClient.invalidateQueries({ queryKey: ["settings", "exchange-rates"] }),
            queryClient.invalidateQueries({ queryKey: ["settings", "currency-history"] }),
            queryClient.invalidateQueries({ queryKey: ["settings", "exchange-rate-change-logs"] }),
        ]);
    }, [queryClient]);

    const createCurrencyMutation = useMutation({
        mutationFn: (payload: {
            name: string;
            code: string;
            isBase: boolean;
            fiscalYearId?: string;
            initialRateToNpr?: number;
        }) =>
            currencyApi.create({
                ...payload,
                isActive: true,
            }),
        onSuccess: async () => {
            await invalidateCurrencyData();
            toast({ title: "Currency created" });
            setAddOpen(false);
            setAddForm(EMPTY_ADD_FORM);
        },
        onError: (error: Error) => {
            toast({
                title: "Failed to create currency",
                description: error.message,
                variant: "destructive",
            });
        },
    });

    const setRateMutation = useMutation({
        mutationFn: (payload: {
            rateToNpr: number;
            reason: string;
            row: CurrencyTableRow;
            fiscalYearId: string;
        }) => {
            if (!payload.row.exchangeRateId) {
                return exchangeRateApi.create({
                    currencyId: payload.row.id,
                    fiscalYearId: payload.fiscalYearId,
                    rateToNpr: payload.rateToNpr,
                });
            }

            return exchangeRateApi.update(payload.row.exchangeRateId, {
                rateToNpr: payload.rateToNpr,
                reason: payload.reason,
            });
        },
        onSuccess: async () => {
            await invalidateCurrencyData();
            toast({ title: "Exchange rate saved" });
            setEditingRow(null);
            setRateToNpr("");
            setOverrideReason("");
        },
        onError: (error: Error) => {
            toast({
                title: "Failed to save exchange rate",
                description: error.message,
                variant: "destructive",
            });
        },
    });

    const toggleStatusMutation = useMutation({
        mutationFn: (row: CurrencyTableRow) =>
            row.isActive
                ? currencyApi.deactivate(row.id, effectiveFiscalYearId || undefined)
                : currencyApi.activate(row.id, effectiveFiscalYearId || undefined),
        onSuccess: async (_, row) => {
            await invalidateCurrencyData();
            toast({ title: row.isActive ? "Currency deactivated" : "Currency activated" });
        },
        onError: (error: Error) => {
            toast({
                title: "Failed to update currency status",
                description: error.message,
                variant: "destructive",
            });
        },
    });

    const existingCodes = useMemo(
        () => (currenciesQuery.data ?? []).map((currency: CurrencyDto) => currency.code.toUpperCase()),
        [currenciesQuery.data],
    );

    const handleAddCurrency = useCallback(() => {
        if (!canAddCurrency) return;

        const name = addForm.name.trim();
        const code = addForm.code.trim().toUpperCase();
        const isBaseCurrency = addForm.isBase || code === "NPR";
        const parsedInitialRate = Number(addForm.initialRateToNpr);

        if (!name || !/^[A-Z]{3}$/.test(code) || existingCodes.includes(code)) {
            return;
        }

        if (
            !isBaseCurrency &&
            (!Number.isFinite(parsedInitialRate) || parsedInitialRate <= 0)
        ) {
            toast({
                title: "Initial rate is required",
                description: "Enter a valid initial exchange rate to NPR.",
                variant: "destructive",
            });
            return;
        }

        createCurrencyMutation.mutate({
            name,
            code,
            isBase: isBaseCurrency,
            fiscalYearId: effectiveFiscalYearId || undefined,
            initialRateToNpr: isBaseCurrency ? 1 : parsedInitialRate,
        });
    }, [
        addForm,
        canAddCurrency,
        existingCodes,
        createCurrencyMutation,
        effectiveFiscalYearId,
        toast,
    ]);

    const handleOpenEditRate = useCallback((row: CurrencyTableRow) => {
        if (!row.isActive || !canEditRates) return;

        setEditingRow(row);
        setRateToNpr(row.currentRate ? String(row.currentRate) : "");
        setOverrideReason("");
    }, [canEditRates]);

    const handleSaveRate = useCallback(() => {
        if (!editingRow || !effectiveFiscalYearId) return;
        if (!editingRow.isActive || !canEditRates) return;

        const parsedRate = Number(rateToNpr);
        if (!Number.isFinite(parsedRate) || parsedRate <= 0) return;

        if (
            editingRow.exchangeRateId &&
            requiresOverrideReason &&
            overrideReason.trim().length === 0
        ) {
            return;
        }

        setRateMutation.mutate({
            row: editingRow,
            fiscalYearId: effectiveFiscalYearId,
            rateToNpr: parsedRate,
            reason: overrideReason.trim(),
        });
    }, [
        editingRow,
        effectiveFiscalYearId,
        overrideReason,
        rateToNpr,
        setRateMutation,
        canEditRates,
        requiresOverrideReason,
    ]);

    const handleToggleStatus = useCallback((row: CurrencyTableRow) => {
        // Inactive currencies are view-only as requested.
        // if (!row.isActive || !canToggleCurrencyStatus) return;
        toggleStatusMutation.mutate(row);
    }, [canToggleCurrencyStatus, effectiveFiscalYearId, toggleStatusMutation]);

    const historyRows = useMemo<RateHistoryItem[]>(
        () => (historyQuery.data ?? []).map((item) => ({ ...item })),
        [historyQuery.data],
    );

    const downloadLogCsv = useCallback(() => {
        const header = ["Date", "Currency", "Old Rate", "New Rate", "Reason", "Changed By"];
        const body = allLogRows.map((entry) => {
            const when = new Date(entry.changedAt).toISOString();
            const currency = currencyById.get(entry.currencyId)?.code ?? entry.currencyCode ?? "-";
            return [
                when,
                currency,
                formatOldRateForLog(entry),
                formatRate(entry.newRate),
                (entry.reason ?? "").replace(/"/g, '""'),
                (entry.changedByName ?? "Super Admin").replace(/"/g, '""'),
            ];
        });

        const csv = [header, ...body]
            .map((line) => line.map((value) => `"${value}"`).join(","))
            .join("\n");

        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `exchange-rate-log-${effectiveFiscalYearId || "fy"}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, [allLogRows, currencyById, effectiveFiscalYearId]);

    const isLoading =
        fiscalYearsQuery.isLoading ||
        currenciesQuery.isLoading ||
        exchangeRatesQuery.isLoading ||
        previousExchangeRatesQuery.isLoading ||
        logsQuery.isLoading;

    return (
        <div className="max-w-4xl mx-auto space-y-5 page-enter">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Currencies &amp; Exchange Rates</h1>
                    <p className="text-xs text-muted-foreground">
                        Section 2.2 - Annual fixed rates - Changes permanently logged - Super Admin only
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setShowFullLog((v) => !v)}>
                        {showFullLog ? "Hide Full Log" : "View Full Log"}
                    </Button>
                    <Button onClick={() => setAddOpen(true)} disabled={!canAddCurrency} size="sm" className="h-8 text-xs">
                        <Plus className="mr-1 h-3.5 w-3.5" /> Add Currency
                    </Button>
                </div>
            </header>

            <section className="px-4 py-3 surface-panel">
                <Alert className="border-primary/25 bg-primary/10">
                    <Info className="w-4 h-4 text-primary" />
                    <AlertDescription className="text-xs text-muted-foreground">
                        How rate changes work: Rates are locked at fiscal year start and cannot be edited directly. Mid-year overrides are permitted by Super Admin only, require a written reason, and are permanently logged. Existing transactions always keep the rate they were created with.
                    </AlertDescription>
                </Alert>
            </section>


            <section className="flex flex-wrap items-center gap-2">
                {fiscalYears.map((fiscalYear) => (
                    <button
                        key={fiscalYear.id}
                        onClick={() => setSelectedFiscalYearId(fiscalYear.id)}
                        className={cn(
                            "rounded-lg border px-3 py-2 text-left transition-colors",
                            effectiveFiscalYearId === fiscalYear.id
                                ? "border-primary/40 bg-primary/10"
                                : "border-border/70 bg-card hover:bg-muted/50",
                        )}
                    >
                        <p className="text-xs font-semibold text-foreground">{fiscalYear.label}</p>
                        <p className="text-[10px] text-muted-foreground">
                            {fiscalYear.isClosed ? "Closed" : fiscalYear.isActive ? "Active" : "Planning"}
                        </p>
                    </button>
                ))}
            </section>

            {isLoading ? (
                <section className="p-4 text-sm surface-panel text-muted-foreground">
                    Loading currencies and rates...
                </section>
            ) : (
                <CurrencyTable
                    rows={rows}
                    canManage={canManage}
                    fiscalYearMode={fiscalYearMode}
                    canEditRates={canEditRates}
                    canToggleStatus={canToggleCurrencyStatus}
                    fiscalYearLabel={selectedFiscalYearLabel}
                    baseCurrencyCode={baseCurrencyCode}
                    logsByCurrencyId={logsByCurrencyId}
                    onEditRate={handleOpenEditRate}
                    onToggleStatus={handleToggleStatus}
                />
            )}

            {(currenciesQuery.isError || exchangeRatesQuery.isError || logsQuery.isError) ? (
                <section className="px-4 py-3 surface-panel">
                    <Alert variant="destructive">
                        <AlertDescription>
                            {currenciesQuery.error?.message || exchangeRatesQuery.error?.message || logsQuery.error?.message || "Failed to load currency data."}
                        </AlertDescription>
                    </Alert>
                </section>
            ) : null}

            <section className="px-4 py-3 surface-panel">
                <p className="mb-3 text-sm font-semibold text-foreground">How Rate Changes Impact Transactions</p>
                <div className="grid gap-3 md:grid-cols-3">
                    <div className="p-3 border rounded-lg border-border/70 bg-muted/30">
                        <p className="text-sm font-medium text-foreground">Before Override Date</p>
                        <p className="mt-1 text-xs text-muted-foreground">All invoices, budgets, and receipts keep the original rate. No recalculation or retroactive changes.</p>
                    </div>
                    <div className="p-3 border rounded-lg border-amber-500/30 bg-amber-500/10">
                        <p className="text-sm font-medium text-foreground">At Override Point</p>
                        <p className="mt-1 text-xs text-muted-foreground">Audit log records old rate, new rate, date/time, user, and written reason. Permanent history.</p>
                    </div>
                    <div className="p-3 border rounded-lg border-emerald-500/30 bg-emerald-500/10">
                        <p className="text-sm font-medium text-foreground">After Override Date</p>
                        <p className="mt-1 text-xs text-muted-foreground">New bookings, budgets, and invoices automatically use the updated rate.</p>
                    </div>
                </div>
            </section>

            <AdditionalCurrencySettings canManage={canManage} />

            {showFullLog && (
                <section className="p-0 overflow-hidden surface-panel">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-border/70 bg-muted/30">
                        <div>
                            <p className="text-sm font-semibold text-foreground">Full Rate Change Log - {selectedFiscalYearLabel}</p>
                            <p className="text-[11px] text-muted-foreground">Immutable audit trail - all entries are permanent and cannot be deleted.</p>
                        </div>
                        <Button variant="outline" size="sm" className="text-xs h-7" onClick={downloadLogCsv}>
                            <Download className="mr-1 h-3.5 w-3.5" /> Export CSV
                        </Button>
                    </div>


                    <div className="max-h-[420px] overflow-y-auto">
                        <table className="w-full border-collapse">
                            <thead>
                                <tr className="text-left border-b border-border/70 bg-muted/20">
                                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Date &amp; Time</th>
                                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Currency</th>
                                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Old Rate</th>
                                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">New Rate</th>
                                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Reason</th>
                                    <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Type</th>
                                </tr>
                            </thead>
                            <tbody>
                                {allLogRows.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-3 py-6 text-xs text-center text-muted-foreground">
                                            No rate changes have been logged for this fiscal year yet.
                                        </td>
                                    </tr>
                                ) : (
                                    allLogRows.map((entry) => {
                                        const currency = currencyById.get(entry.currencyId);
                                        const logType = getLogType(entry);
                                        return (
                                            <tr key={entry.id} className="border-b border-border/70">
                                                <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">
                                                    {formatLogDateTime(entry.changedAt)}
                                                </td>
                                                <td className="px-3 py-2 text-xs font-semibold text-foreground">{currency?.code ?? entry.currencyCode ?? "-"}</td>
                                                <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{formatOldRateForLog(entry)}</td>
                                                <td className="px-3 py-2 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">{formatRate(entry.newRate)}</td>
                                                <td className="px-3 py-2 text-xs text-muted-foreground">{entry.reason || "-"}</td>
                                                <td className="px-3 py-2 text-xs">
                                                    <Badge
                                                        variant="secondary"
                                                        className={cn(
                                                            "h-5 border px-2 text-[10px] tracking-wide",
                                                            logType === "FY SET"
                                                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                                                : "border-amber-500/35 bg-amber-500/20 text-amber-700 dark:text-amber-300",
                                                        )}
                                                    >
                                                        {logType}
                                                    </Badge>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            <AddCurrencyDialog
                open={isAddOpen}
                form={addForm}
                existingCodes={existingCodes}
                isSubmitting={createCurrencyMutation.isPending}
                onClose={() => {
                    setAddOpen(false);
                    setAddForm(EMPTY_ADD_FORM);
                }}
                onChange={setAddForm}
                onSubmit={handleAddCurrency}
            />

            <ExchangeRateDialog
                open={Boolean(editingRow)}
                currencyName={editingRow?.name ?? ""}
                currencyCode={editingRow?.code ?? ""}
                fiscalYearLabel={selectedFiscalYearLabel}
                hasExistingRate={Boolean(editingRow?.exchangeRateId)}
                requiresReason={requiresOverrideReason}
                initialRate={editingRow?.currentRate ? Number(editingRow.currentRate) : undefined}
                rateToNpr={rateToNpr}
                reason={overrideReason}
                isSubmitting={setRateMutation.isPending}
                onRateChange={setRateToNpr}
                onReasonChange={setOverrideReason}
                onSubmit={handleSaveRate}
                onClose={() => {
                    setEditingRow(null);
                    setRateToNpr("");
                    setOverrideReason("");
                }}
            />

            <ExchangeRateHistoryDialog
                open={Boolean(historyRow)}
                currencyCode={historyRow?.code ?? ""}
                history={historyRows}
                isLoading={historyQuery.isLoading}
                onClose={() => setHistoryRow(null)}
            />
        </div>
    );
}
