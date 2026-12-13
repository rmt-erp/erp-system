"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Ban, ChevronLeft, ChevronRight, Loader2, Lock, Plus, RefreshCw, Search, ShoppingBag } from "lucide-react";
import {
  approvalStatusOf,
  extraSalesApi,
  type ExtraSale,
  type ExtraSalePaymentStatus,
  type ExtraSaleStatusFilter,
} from "@/lib/api/extraSalesApi";
import { useCanCreateExtraSale } from "@/hooks/use-can-create-extra-sale";
import { SHOW_HIDDEN_PAYMENT_FIELDS } from "./components/payment-fields";

// ─────────────────────────────────────────────────────────────────────────────
// Extra Sales — every extra sale in one table (like All Bookings).
// "Create Extra Sale" is only shown to the Sales department and the Super Admin.
// Approval flow (Super Admin):
//   • pending  — red row with a red lock; the EX number is NOT clickable until the Super Admin approves it;
//   • approved — normal row; the EX number opens the extra sale's itinerary;
//   • declined — hidden from the main table; only shown under the "Declined" filter (grey row, not clickable).
// ─────────────────────────────────────────────────────────────────────────────

const PAGE_SIZE = 25;

/** The status filter. "All" = approved + pending — declined extra sales only show under "Declined". */
const STATUS_FILTERS: { value: ExtraSaleStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "approved", label: "Approved" },
  { value: "pending", label: "Pending" },
  { value: "declined", label: "Declined" },
];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-03" → "03 Jan 2027" (parsed by hand so the time zone can never shift the day). */
function fmtDate(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return "—";
  return `${m[3]} ${MONTHS_SHORT[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** An ISO timestamp → "03 Jan 2027". */
function fmtCreated(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

const money = (n: number | null | undefined, currency: string) =>
  `${currency} ${Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const controlClass =
  "h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400";

const thClass =
  "whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const tdClass = "border-b border-slate-100 px-3 py-2.5 align-top text-[12.5px] text-slate-700";

function Dash() {
  return <span className="text-slate-300">—</span>;
}

/**
 * The EX number opens the extra sale's itinerary:
 *   • linked to a QT booking → that booking's detail page, Itinerary tab, "Extra itinerary";
 *   • not linked             → its own booking-style page (the EX number plays the QT number).
 * An extra sale saved before itineraries were kept has no page yet; the first click creates it.
 */
function ExNumberLink({ x }: { x: ExtraSale }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const linkClass = "font-semibold text-orange-600 hover:text-orange-700 hover:underline";

  if (x.extraBookingId) {
    const href = x.bookingId
      ? `/bookings/${x.bookingId}?tab=itinerary&scope=extra`
      : `/bookings/${x.extraBookingId}`;
    return (
      <Link href={href} className={linkClass} title="Open the itinerary of this extra sale">
        {x.exNumber}
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      title={failed ? "Could not open — click to try again" : "Open the itinerary of this extra sale"}
      className={`${linkClass} text-left disabled:opacity-60`}
      onClick={async () => {
        setBusy(true);
        setFailed(false);
        try {
          const t = await extraSalesApi.open(x.id);
          router.push(t.standalone ? `/bookings/${t.extraBookingId}` : `/bookings/${t.bookingId}?tab=itinerary&scope=extra`);
        } catch {
          setFailed(true);
        } finally {
          setBusy(false);
        }
      }}
    >
      {x.exNumber}
      {busy && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}
      {failed && <span className="ml-1 text-[11px] font-normal text-rose-600">retry</span>}
    </button>
  );
}

/**
 * Payment Status of one extra sale — a Confirmed / Cancelled dropdown for the Sales department and the Super Admin
 * (the same people who can create an extra sale); a read-only chip for everyone else. Saves on change.
 */
function PaymentStatusCell({ x, disabled }: { x: ExtraSale; disabled: boolean }) {
  const qc = useQueryClient();
  const canEdit = useCanCreateExtraSale() && !disabled;
  const [value, setValue] = useState<ExtraSalePaymentStatus | "">(x.paymentStatus ?? "");
  const [error, setError] = useState<string | null>(null);

  // Follow the server copy after a refetch.
  useEffect(() => setValue(x.paymentStatus ?? ""), [x.paymentStatus]);

  const save = useMutation({
    mutationFn: (status: ExtraSalePaymentStatus) => extraSalesApi.setPaymentStatus(x.id, status),
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: ["extra-sales"] });
    },
    onError: (e: any) => {
      setValue(x.paymentStatus ?? ""); // roll back
      setError(e?.response?.data?.message ?? e?.message ?? "Could not save");
    },
  });

  const tone =
    value === "confirmed"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : value === "cancelled"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-slate-200 bg-white text-slate-500";

  if (!canEdit) {
    return value ? (
      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone}`}>
        {value === "confirmed" ? "Confirmed" : "Cancelled"}
      </span>
    ) : (
      <Dash />
    );
  }

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <select
          value={value}
          disabled={save.isPending}
          aria-label={`Payment status of ${x.exNumber}`}
          onChange={(e) => {
            const next = e.target.value as ExtraSalePaymentStatus;
            if (!next) return;
            setValue(next);
            save.mutate(next);
          }}
          className={`h-8 rounded-md border px-2 text-[12px] font-semibold outline-none focus:border-slate-400 disabled:opacity-60 ${tone}`}
        >
          <option value="" disabled>
            Select…
          </option>
          <option value="confirmed">Confirmed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
      </div>
      {error && <div className="mt-0.5 text-[11px] text-rose-600">{error}</div>}
    </div>
  );
}

function ExtraSaleRow({ x }: { x: ExtraSale }) {
  const services = x.serviceItems ?? [];
  const status = approvalStatusOf(x);
  // Pending: the whole row is red and the EX number carries a red lock. Declined: grey. Neither can be opened.
  const unverified = status === "pending";
  const declined = status === "declined";
  const tdc = unverified
    ? tdClass.replace("border-slate-100", "border-red-200").replace("text-slate-700", "text-red-700")
    : declined
      ? tdClass.replace("text-slate-700", "text-slate-400")
      : tdClass;
  return (
    <tr
      className={unverified ? "bg-red-50" : declined ? "bg-slate-50" : "hover:bg-orange-50/50"}
      title={
        unverified
          ? "Pending — waiting for the Super Admin's approval"
          : declined
            ? "Declined by the Super Admin"
            : undefined
      }
    >
      <td className={`${tdc} whitespace-nowrap`}>
        <div className="flex items-center gap-1.5">
          {unverified && (
            <span title="Pending approval" className="inline-flex shrink-0">
              <Lock className="h-3.5 w-3.5 text-red-600" aria-label="Pending approval" />
            </span>
          )}
          {declined && (
            <span title="Declined" className="inline-flex shrink-0">
              <Ban className="h-3.5 w-3.5 text-slate-400" aria-label="Declined" />
            </span>
          )}
          {status === "approved" ? (
            <ExNumberLink x={x} />
          ) : (
            // Not approved → not clickable.
            <span
              className={`font-semibold ${unverified ? "text-red-700" : "text-slate-400 line-through"} cursor-not-allowed`}
              title={unverified ? "Available once the Super Admin approves" : "Declined — cannot be opened"}
            >
              {x.exNumber}
            </span>
          )}
        </div>
        {unverified && (
          <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-red-600">Pending approval</div>
        )}
        {declined && (
          <div
            className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500"
            title={x.declineReason ? `Reason: ${x.declineReason}` : undefined}
          >
            Declined
          </div>
        )}
      </td>
      <td className={`${tdc} whitespace-nowrap`}>{x.qtNumber || <Dash />}</td>
      <td className={tdc}>{x.companyName || <Dash />}</td>
      <td className={`${tdc} whitespace-nowrap`}>{fmtDate(x.serviceDate)}</td>
      <td className={tdc}>{x.paxGroupName || <Dash />}</td>
      <td className={`${tdc} whitespace-nowrap`}>{x.fileNumber || <Dash />}</td>
      <td className={tdc}>{x.agentName || <Dash />}</td>
      <td className={tdc}>{x.tourLeader || <Dash />}</td>
      <td className={`${tdc} text-center`}>{x.paxCount ?? <Dash />}</td>
      <td className={tdc}>
        {services.length === 0 ? (
          <Dash />
        ) : (
          <div className="flex flex-col gap-0.5">
            {services.map((s, i) => (
              <span key={`${s.id ?? s.name}-${i}`}>{s.name}</span>
            ))}
          </div>
        )}
      </td>
      <td className={`${tdc} whitespace-nowrap`}>
        {money(x.unitPrice, x.currency)}
        <span className={`ml-1 text-[11px] ${unverified ? "text-red-400" : "text-slate-400"}`}>{x.priceBasis === "per_person" ? "/ person" : "total"}</span>
      </td>
      <td className={`${tdc} whitespace-nowrap font-semibold ${unverified || declined ? "" : "text-slate-900"}`}>{money(x.totalAmount, x.currency)}</td>
      <td className={tdc}>{x.paymentCollectionBy || <Dash />}</td>
      <td className={`${tdc} whitespace-nowrap`}>
        <PaymentStatusCell x={x} disabled={declined} />
      </td>
      {SHOW_HIDDEN_PAYMENT_FIELDS && <td className={tdc}>{x.allowancePayable || <Dash />}</td>}
      {SHOW_HIDDEN_PAYMENT_FIELDS && (
        <td className={`${tdc} whitespace-nowrap`}>
          {x.allowancePaidDate ? fmtDate(x.allowancePaidDate) : <Dash />}
        </td>
      )}
      <td className={`${tdc} whitespace-nowrap`}>
        {x.commissionPayable != null ? money(x.commissionPayable, x.currency) : <Dash />}
      </td>
      {SHOW_HIDDEN_PAYMENT_FIELDS && (
        <td className={`${tdc} whitespace-nowrap`}>
          {x.commissionPayableDate ? fmtDate(x.commissionPayableDate) : <Dash />}
        </td>
      )}
      <td className={tdc}>{x.commissionTourLeader || <Dash />}</td>
      <td className={tdc}>
        <div>{x.createdByName || <Dash />}</div>
        <div className={`text-[11px] ${unverified ? "text-red-400" : "text-slate-400"}`}>{fmtCreated(x.createdAt)}</div>
      </td>
    </tr>
  );
}

export default function ExtraSalesPage() {
  const canCreate = useCanCreateExtraSale();

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  const [status, setStatus] = useState<ExtraSaleStatusFilter>("all");
  const [page, setPage] = useState(1);

  // Search as the user types, without firing a request for every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const yearsQuery = useQuery({
    queryKey: ["extra-sales", "years"],
    queryFn: extraSalesApi.years,
    staleTime: 60_000,
  });

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["extra-sales", "list", { search, year, status, page }],
    queryFn: () =>
      extraSalesApi.list({
        search: search || undefined,
        year: year === "all" ? undefined : Number(year),
        status,
        page,
        limit: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const rows = data?.data ?? [];
  const meta = data?.meta;
  const filtersActive = !!search || year !== "all" || status !== "all";

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50">
            <ShoppingBag className="h-5 w-5 text-orange-500" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Extra Sales</h1>
            <p className="text-xs text-slate-500">Every extra service sold, with its EX reference number.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search EX no, QT, file, pax, agent…"
              className={`${controlClass} w-72 pl-8`}
            />
          </div>
          <select
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setPage(1);
            }}
            className={controlClass}
            aria-label="Year"
          >
            <option value="all">All years</option>
            {(yearsQuery.data ?? []).map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {/* Sales department + Super Admin only */}
          {canCreate && (
            <Link
              href="/extra-sales/new"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-orange-500 px-3 text-sm font-medium text-white shadow-sm hover:bg-orange-600"
            >
              <Plus className="h-4 w-4" />
              Create Extra Sale
            </Link>
          )}
        </div>
      </div>

      {/* Status filter — declined extra sales are hidden from "All" and only show under "Declined". */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter by status">
        {STATUS_FILTERS.map((f) => {
          const active = status === f.value;
          return (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setStatus(f.value);
                setPage(1);
              }}
              className={`h-8 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                active
                  ? "border-orange-500 bg-orange-500 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading extra sales…
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Could not load extra sales{error instanceof Error && error.message ? `: ${error.message}` : "."}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-16 text-center text-sm text-slate-500">
          {filtersActive ? "No extra sales match your filters." : "No extra sales yet."}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className={`w-full border-collapse ${SHOW_HIDDEN_PAYMENT_FIELDS ? "min-w-[2550px]" : "min-w-[2150px]"}`}>
              <thead>
                <tr>
                  <th className={thClass}>EX No</th>
                  <th className={thClass}>QT No</th>
                  <th className={thClass}>Company</th>
                  <th className={thClass}>Service Date</th>
                  <th className={thClass}>Pax / Group</th>
                  <th className={thClass}>File No</th>
                  <th className={thClass}>Agent</th>
                  <th className={thClass}>Group / Tour Leader</th>
                  <th className={`${thClass} text-center`}>Pax</th>
                  <th className={thClass}>Service</th>
                  <th className={thClass}>Price</th>
                  <th className={thClass}>Total</th>
                  <th className={thClass}>Payment Collection By</th>
                  <th className={thClass}>Payment Status</th>
                  {SHOW_HIDDEN_PAYMENT_FIELDS && <th className={thClass}>Allowance Payable</th>}
                  {SHOW_HIDDEN_PAYMENT_FIELDS && <th className={thClass}>Allowance Date Paid</th>}
                  <th className={thClass}>Commission Payable</th>
                  {SHOW_HIDDEN_PAYMENT_FIELDS && <th className={thClass}>Commission Payable Date</th>}
                  <th className={thClass}>Commission Payable TL</th>
                  <th className={thClass}>Created By</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <ExtraSaleRow key={x.id} x={x} />
                ))}
              </tbody>
            </table>
          </div>

          {meta && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
              <span>
                {meta.total} extra sale{meta.total === 1 ? "" : "s"}
                {isFetching ? " · updating…" : ""}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={meta.page <= 1}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span>
                  Page {meta.page} of {meta.totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  disabled={meta.page >= meta.totalPages}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}