"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { cn } from "@/lib/utils";
import { Info, Plus } from "lucide-react";

import {
  AddCurrencyDialog,
  type AddCurrencyForm,
} from "./components/AddCurrencyDialog";
import { AdditionalCurrencySettings } from "./components/AdditionalCurrencySettings";
import { CurrencyTable } from "./components/CurrencyTable";
import { type CurrencyTableRow } from "./components/CurrencyRow";
import { ExchangeRateDialog } from "./components/ExchangeRateDialog";
import { ExchangeRateHistoryDialog } from "./components/ExchangeRateHistoryDialog";
import { RateChangeLog } from "./components/RateChangeLog";
import { RateImpactInfo } from "./components/RateImpactInfo";
import { useCurrencyData } from "./components/useCurrencyData";
import { useCurrencyMutations } from "./components/useCurrencyMutation";

const EMPTY_ADD_FORM: AddCurrencyForm = {
  name: "",
  code: "",
  isBase: false,
  initialRateToNpr: "",
};

export default function CurrencyPage() {
  // ── Dialog / panel state ───────────────────────────────────────────────────
  const [isAddOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState<AddCurrencyForm>(EMPTY_ADD_FORM);

  const [editingRow, setEditingRow] = useState<CurrencyTableRow | null>(null);
  const [rateToNpr, setRateToNpr] = useState("");
  const [overrideReason, setOverrideReason] = useState("");

  const [historyRow, setHistoryRow] = useState<CurrencyTableRow | null>(null);
  const [showFullLog, setShowFullLog] = useState(false);

  // ── Data ───────────────────────────────────────────────────────────────────
  const {
    fiscalYears,
    effectiveFiscalYearId,
    selectedFiscalYearLabel,
    fiscalYearMode,
    setSelectedFiscalYearId,
    rows,
    logsByCurrencyId,
    allLogRows,
    currencyById,
    existingCodes,
    baseCurrencyCode,
    historyRows,
    historyQuery,
    isLoading,
    hasError,
    errorMessage,
  } = useCurrencyData(historyRow?.id);

  // ── Permission flags ───────────────────────────────────────────────────────
  const canAddCurrency = fiscalYearMode !== "closed";
  const canEditRates = fiscalYearMode !== "closed";
  const canToggleCurrencyStatus = fiscalYearMode !== "closed";
  const requiresOverrideReason = fiscalYearMode === "active";

  const fiscalYearModeTone =
    fiscalYearMode === "closed"
      ? "border-destructive/25 bg-destructive/10"
      : fiscalYearMode === "active"
        ? "border-amber-500/25 bg-amber-500/10"
        : "border-emerald-500/25 bg-emerald-500/10";

  // ── Mutations ──────────────────────────────────────────────────────────────
  const {
    createCurrencyMutation,
    setRateIsPending,
    toggleStatusIsPending,
    handleAddCurrency,
    handleSaveRate,
    handleToggleStatus,
  } = useCurrencyMutations({
    effectiveFiscalYearId,
    existingCodes,
    canAddCurrency,
    canEditRates,
    requiresOverrideReason,
    onCurrencyAdded: () => {
      setAddOpen(false);
      setAddForm(EMPTY_ADD_FORM);
    },
    onRateSaved: () => {
      setEditingRow(null);
      setRateToNpr("");
      setOverrideReason("");
    },
  });

  // ── Local handlers ─────────────────────────────────────────────────────────
  const handleOpenEditRate = (row: CurrencyTableRow) => {
    if (!row.isActive || !canEditRates) return;
    setEditingRow(row);
    setRateToNpr(row.currentRate ? String(row.currentRate) : "");
    setOverrideReason("");
  };

  const handleCloseEditRate = () => {
    setEditingRow(null);
    setRateToNpr("");
    setOverrideReason("");
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    // Entire page requires settings.view — no view, no page
    <Can
      permissions={["settings.view", "currency.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback mode="inline" action="view currency settings" />
        </div>
      }
    >
      <div className="max-w-4xl mx-auto space-y-5 page-enter">
        {/* ── Page header ─────────────────────────────────────────────────── */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Currencies &amp; Exchange Rates
            </h1>
            <p className="text-xs text-muted-foreground">
              Annual fixed rates · Changes permanently logged · Super Admin only
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* View Full Log — settings.manage only */}
            <Can permissions={["settings.manage", "currency.manage"]}>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setShowFullLog((v) => !v)}
              >
                {showFullLog ? "Hide Full Log" : "View Full Log"}
              </Button>
            </Can>

            {/* Add Currency — settings.manage only */}
            <Can permissions={["settings.manage", "currency.manage"]}>
              <Button
                size="sm"
                className="h-8 text-xs"
                disabled={!canAddCurrency}
                onClick={() => setAddOpen(true)}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Currency
              </Button>
            </Can>
          </div>
        </header>

        {/* ── Info banner ─────────────────────────────────────────────────── */}
        <section className="px-4 py-3 surface-panel">
          <Alert className="border-primary/25 bg-primary/10">
            <Info className="w-4 h-4 text-primary" />
            <AlertDescription className="text-xs text-muted-foreground">
              Rates are locked at fiscal year start and cannot be edited
              directly. Mid-year overrides require a written reason and are
              permanently logged. Existing transactions always keep the rate
              they were created with.
            </AlertDescription>
          </Alert>
        </section>

        {/* ── Fiscal year selector ─────────────────────────────────────────── */}
        <section className="flex flex-wrap items-center gap-2">
          {fiscalYears.map((fy) => (
            <button
              key={fy.id}
              onClick={() => setSelectedFiscalYearId(fy.id)}
              className={cn(
                "rounded-lg border px-3 py-2 text-left transition-colors",
                effectiveFiscalYearId === fy.id
                  ? "border-primary/40 bg-primary/10"
                  : "border-border/70 bg-card hover:bg-muted/50",
              )}
            >
              <p className="text-xs font-semibold text-foreground">
                {fy.label}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {fy.isClosed ? "Closed" : fy.isActive ? "Active" : "Planning"}
              </p>
            </button>
          ))}
        </section>

        {/* ── FY mode badge ────────────────────────────────────────────────── */}
        {effectiveFiscalYearId ? (
          <div
            className={cn(
              "flex items-center gap-2 rounded-lg border px-4 py-2.5",
              fiscalYearModeTone,
            )}
          >
            <Badge variant="outline" className="text-[10px]">
              {fiscalYearMode === "closed"
                ? "Closed FY"
                : fiscalYearMode === "active"
                  ? "Active FY"
                  : "Planning FY"}
            </Badge>
            <p className="text-xs text-muted-foreground">
              {fiscalYearMode === "closed"
                ? "Rates are locked. No changes allowed."
                : fiscalYearMode === "active"
                  ? "Mid-year overrides are permitted but require a written reason."
                  : "Rates can be set freely — no reason required."}
            </p>
          </div>
        ) : null}

        {/* ── Currency table ───────────────────────────────────────────────── */}
        {isLoading ? (
          <section className="p-4 text-sm surface-panel text-muted-foreground">
            Loading currencies and rates...
          </section>
        ) : (
          <CurrencyTable
            rows={rows}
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

        {/* ── Data error ───────────────────────────────────────────────────── */}
        {hasError ? (
          <section className="px-4 py-3 surface-panel">
            <Alert variant="destructive">
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          </section>
        ) : null}

        {/* ── Rate impact explainer ────────────────────────────────────────── */}
        <RateImpactInfo />

        {/* ── Additional settings — Can enforced inside component ──────────── */}
        <AdditionalCurrencySettings />

        {/* ── Full audit log — Can enforced inside RateChangeLog ───────────── */}
        <RateChangeLog
          visible={showFullLog}
          fiscalYearLabel={selectedFiscalYearLabel}
          allLogRows={allLogRows}
          currencyById={currencyById}
          effectiveFiscalYearId={effectiveFiscalYearId}
          rows={rows}
        />

        {/* ── Dialogs ──────────────────────────────────────────────────────── */}

        {/* Add Currency — only settings.manage can open */}
        <Can permissions={["settings.manage", "currency.manage"]}>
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
            onSubmit={() => handleAddCurrency(addForm)}
          />
        </Can>

        {/* Edit / Set rate — only settings.manage */}
        <Can permissions={["settings.manage", "currency.manage"]}>
          <ExchangeRateDialog
            open={Boolean(editingRow)}
            currencyName={editingRow?.name ?? ""}
            currencyCode={editingRow?.code ?? ""}
            fiscalYearLabel={selectedFiscalYearLabel}
            hasExistingRate={Boolean(editingRow?.exchangeRateId)}
            requiresReason={requiresOverrideReason}
            initialRate={
              editingRow?.currentRate
                ? Number(editingRow.currentRate)
                : undefined
            }
            rateToNpr={rateToNpr}
            reason={overrideReason}
            isSubmitting={setRateIsPending}
            onRateChange={setRateToNpr}
            onReasonChange={setOverrideReason}
            onClose={handleCloseEditRate}
            onSubmit={() =>
              handleSaveRate({
                row: editingRow!,
                rateToNpr,
                reason: overrideReason,
              })
            }
          />
        </Can>

        {/* Rate history — settings.view is sufficient to read */}
        <ExchangeRateHistoryDialog
          open={Boolean(historyRow)}
          currencyCode={historyRow?.code ?? ""}
          history={historyRows}
          isLoading={historyQuery.isLoading}
          onClose={() => setHistoryRow(null)}
        />
      </div>
    </Can>
  );
}
