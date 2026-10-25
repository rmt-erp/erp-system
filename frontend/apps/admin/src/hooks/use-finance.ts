import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import {
  financeApi,
  type AccountQuery,
  type CreateAccountInput,
  type CreateJournalInput,
  type JournalQuery,
  type UpdateAccountInput,
  type UpdateJournalInput,
} from "@/lib/api/financeApi";

const QK = "finance";

const ok = (title: string, description?: string) => toast({ title, description });
const fail = (e: Error) =>
  toast({ title: "Something went wrong", description: e.message, variant: "destructive" });

// ── Lookups ───────────────────────────────────────────────────────────────────

export function useFinanceMeta() {
  return useQuery({
    queryKey: [QK, "meta"],
    queryFn: financeApi.getMeta,
    staleTime: 5 * 60_000,
  });
}

// ── Chart of accounts ─────────────────────────────────────────────────────────

export function useAccounts(params: AccountQuery = {}, enabled = true) {
  return useQuery({
    queryKey: [QK, "accounts", params],
    queryFn: () => financeApi.listAccounts(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateAccountInput) => financeApi.createAccount(dto),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: [QK, "accounts"] });
      ok("Account created", `${a.code} — ${a.name}`);
    },
    onError: fail,
  });
}

export function useUpdateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateAccountInput }) => financeApi.updateAccount(id, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK, "accounts"] });
      ok("Account updated");
    },
    onError: fail,
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.deleteAccount(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK, "accounts"] });
      ok("Account deleted");
    },
    onError: fail,
  });
}

export function useSeedDefaultAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: financeApi.seedDefaultAccounts,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: [QK, "accounts"] });
      ok(
        r.created > 0 ? "Default accounts added" : "Nothing to add",
        r.created > 0
          ? `${r.created} missing account${r.created === 1 ? "" : "s"} created.`
          : "Every default account already exists.",
      );
    },
    onError: fail,
  });
}

// ── Journal ───────────────────────────────────────────────────────────────────

export function useJournalEntries(params: JournalQuery) {
  return useQuery({
    queryKey: [QK, "journal", "list", params],
    queryFn: () => financeApi.listJournal(params),
    placeholderData: keepPreviousData,
  });
}

export function useJournalEntry(id: string | undefined) {
  return useQuery({
    queryKey: [QK, "journal", "detail", id],
    queryFn: () => financeApi.getJournal(id as string),
    enabled: !!id,
  });
}

/** Anything that changes the ledger must also refresh balances and reports. */
function invalidateLedgerData(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: [QK, "journal"] });
  qc.invalidateQueries({ queryKey: [QK, "accounts"] });
  qc.invalidateQueries({ queryKey: [QK, "reports"] });
}

export function useCreateJournal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateJournalInput) => financeApi.createJournal(dto),
    onSuccess: (e) => {
      invalidateLedgerData(qc);
      ok("Draft saved", e.entryNumber);
    },
    onError: fail,
  });
}

export function useUpdateJournal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateJournalInput }) => financeApi.updateJournal(id, dto),
    onSuccess: (e) => {
      invalidateLedgerData(qc);
      ok("Draft updated", e.entryNumber);
    },
    onError: fail,
  });
}

export function useDeleteJournal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.deleteJournal(id),
    onSuccess: () => {
      invalidateLedgerData(qc);
      ok("Draft deleted");
    },
    onError: fail,
  });
}

export function usePostJournal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => financeApi.postJournal(id),
    onSuccess: (e) => {
      invalidateLedgerData(qc);
      ok("Entry posted", `${e.entryNumber} is now in the ledger.`);
    },
    onError: fail,
  });
}

export function useReverseJournal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason, reversalDate }: { id: string; reason?: string; reversalDate?: string }) =>
      financeApi.reverseJournal(id, { reason, reversalDate }),
    onSuccess: (e) => {
      invalidateLedgerData(qc);
      ok("Entry reversed", `Reversal ${e.entryNumber} posted.`);
    },
    onError: fail,
  });
}

// ── Reports ───────────────────────────────────────────────────────────────────

export function useTrialBalance(params: { asOf?: string; from?: string; hideZero?: boolean }) {
  return useQuery({
    queryKey: [QK, "reports", "trial-balance", params],
    queryFn: () => financeApi.trialBalance(params),
    placeholderData: keepPreviousData,
  });
}

export function useAccountLedger(accountId: string | undefined, params: { from?: string; to?: string }) {
  return useQuery({
    queryKey: [QK, "reports", "ledger", accountId, params],
    queryFn: () => financeApi.accountLedger(accountId as string, params),
    enabled: !!accountId,
    placeholderData: keepPreviousData,
  });
}

// ── Auto-posting ──────────────────────────────────────────────────────────────

export function useAutoPostingStatus(enabled = true) {
  return useQuery({
    queryKey: [QK, "auto-posting", "status"],
    queryFn: financeApi.autoPostingStatus,
    enabled,
    staleTime: 30_000,
  });
}

export function usePostPendingPayments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: financeApi.backfillPending,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: [QK] });
      if (r.attempted === 0) {
        ok("Nothing to post", "Every payment and approved vendor invoice is already in the ledger.");
      } else if (r.failed.length === 0) {
        ok(`Posted ${r.posted} record${r.posted === 1 ? "" : "s"}`, r.remaining ? `${r.remaining} still waiting — run again.` : undefined);
      } else {
        const first = r.failed[0];
        toast({
          title: `Posted ${r.posted}, ${r.failed.length} could not be posted`,
          description: `${first.paymentNumber}: ${first.reason}`,
          variant: "destructive",
        });
      }
    },
    onError: fail,
  });
}

// ── Per booking ───────────────────────────────────────────────────────────────

export function useBookingFinance(bookingId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [QK, "booking", bookingId],
    queryFn: () => financeApi.bookingSummary(bookingId as string),
    enabled: enabled && !!bookingId,
    retry: false,
  });
}

export function usePostBookingPending(bookingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => financeApi.postBookingPending(bookingId),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: [QK] });
      if (r.failed.length === 0) {
        ok(r.attempted === 0 ? "Nothing to post" : `Posted ${r.posted} record${r.posted === 1 ? "" : "s"}`);
      } else {
        const first = r.failed[0];
        toast({
          title: `Posted ${r.posted}, ${r.failed.length} could not be posted`,
          description: `${first.paymentNumber}: ${first.reason}`,
          variant: "destructive",
        });
      }
    },
    onError: fail,
  });
}
