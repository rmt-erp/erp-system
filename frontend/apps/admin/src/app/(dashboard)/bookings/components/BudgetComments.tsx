'use client';

import { createContext, useContext, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MessageCircle, RotateCcw, Send, Trash2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { bookingBudgetApi } from '@/lib/api/bookingBudgetApi';
import type { BudgetKind } from '@/lib/booking-budget';
import { useToast } from '@/hooks/use-toast';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { useAuthStore } from '@/store/auth.store';

/** Lets another screen (Accounts dashboard) send comments through its own routes. Default: the booking routes. */
export const BudgetCommentApiContext = createContext<
  Pick<typeof bookingBudgetApi, 'listComments' | 'addComment' | 'resolveComment' | 'deleteComment'>
>(bookingBudgetApi);

function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

/**
 * The comment bubble of a budget row or section — same look as the Pricing Sheet's (CommentPopover). Red dot: an
 * unresolved thread; green: resolved. `rowKeys` holds more than one key for a preview row that joins several budget
 * lines: all their comments are shown, and a new one goes on the first line.
 */
export function BudgetCommentButton({
  bookingId, kind, rowKeys, label,
}: {
  bookingId: string;
  kind: BudgetKind;
  rowKeys: string[];
  label: string;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const api = useContext(BudgetCommentApiContext);
  const isAdmin = useIsAdmin();
  const userId = useAuthStore((s) => s.user?.id);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const queryKey = ['budget-comments', bookingId, kind];
  // One request shared by every bubble on the page.
  const { data: all = [], isError } = useQuery({
    queryKey,
    queryFn: () => api.listComments(bookingId, kind),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const threads = all.filter((t) => rowKeys.includes(t.rowKey));
  const messages = threads
    .flatMap((t) => t.messages.map((m) => ({ ...m, threadId: t.id })))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const count = messages.filter((m) => m.type === 'comment').length;
  const status = threads.some((t) => t.status === 'open') ? 'open' : threads.length ? 'resolved' : 'none';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (e: any) {
      const m = e?.response?.data?.message;
      toast({ title: 'Could not complete that', description: Array.isArray(m) ? m.join(', ') : m || 'Please try again.', variant: 'destructive' });
      return false;
    } finally {
      await qc.invalidateQueries({ queryKey });
      setBusy(false);
    }
  };
  const post = async () => {
    const value = text.trim();
    if (!value || busy) return;
    const name = label.slice(0, 300) || 'Budget row';
    if (await run(() => api.addComment(bookingId, kind, { rowKey: rowKeys[0], label: name, text: value }))) setText('');
  };
  const toggleResolved = () =>
    run(async () => {
      const resolve = status === 'open';
      for (const t of threads) {
        if ((t.status === 'open') === resolve) await api.resolveComment(bookingId, kind, t.id, resolve);
      }
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button" onClick={(e) => e.stopPropagation()}
          title={status === 'open' ? 'Unresolved comments' : status === 'resolved' ? 'Comments resolved' : 'Add a comment'}
          aria-label={`Comments — ${label}`}
          className="relative inline-flex shrink-0 items-center rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <MessageCircle className={`h-4 w-4 ${status === 'none' ? '' : 'text-slate-600'}`} />
          {status !== 'none' && (
            <span className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full border border-white ${status === 'open' ? 'bg-red-600' : 'bg-green-600'}`} />
          )}
          {count > 0 && <span className="absolute -right-1.5 -top-1.5 text-[9px] font-bold text-slate-500">{count > 9 ? '9+' : count}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-[340px] flex-col p-0 text-left font-normal normal-case" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-200 px-3.5 py-3">
          <span className="min-w-0 truncate text-[13px] font-bold text-slate-800">Comments — {label}</span>
          <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${status === 'open' ? 'bg-red-50 text-red-600' : status === 'resolved' ? 'bg-green-50 text-green-600' : 'bg-slate-100 text-slate-500'}`}>
            {status === 'open' ? 'Unresolved' : status === 'resolved' ? 'Resolved' : 'No issues'}
          </span>
        </div>
        <div className="max-h-60 space-y-2.5 overflow-y-auto px-3.5 py-2.5">
          {isError && <p className="py-2 text-center text-xs text-rose-600">Comments could not be loaded.</p>}
          {!isError && !messages.length && <p className="py-4 text-center text-xs text-slate-400">No comments yet.</p>}
          {messages.map((m) =>
            m.type !== 'comment' ? (
              <div key={m.id} className={`flex items-center gap-1.5 text-[11px] ${m.type === 'resolved' ? 'text-green-600' : 'text-amber-700'}`}>
                {m.type === 'resolved' ? <CheckCircle2 className="h-3 w-3" /> : <RotateCcw className="h-3 w-3" />}
                <b>{m.authorName}</b> {m.text}
                <span className="ml-auto text-slate-300">{timeAgo(m.createdAt)}</span>
              </div>
            ) : (
              <div key={m.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[11.5px] font-bold text-slate-800">{m.authorName}</span>
                    <span className="text-[10px] text-slate-400">{timeAgo(m.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[12.5px] text-slate-700">{m.text}</p>
                </div>
                {(isAdmin || m.authorId === userId) && (
                  <button
                    type="button" disabled={busy} title="Delete comment" aria-label="Delete comment"
                    onClick={() => void run(() => api.deleteComment(bookingId, kind, m.threadId, m.id))}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ),
          )}
        </div>
        <div className="space-y-2 border-t border-slate-200 px-3.5 py-2.5">
          {threads.length > 0 && (
            <button
              type="button" disabled={busy} onClick={() => void toggleResolved()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-bold disabled:opacity-50 ${status === 'open' ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-700'}`}
            >
              {status === 'open' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
              {status === 'open' ? 'Mark resolved' : 'Reopen issue'}
            </button>
          )}
          <div className="flex items-end gap-1.5">
            <textarea
              rows={2} value={text} maxLength={2000} placeholder="Add a comment…"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void post(); } }}
              className="flex-1 resize-none rounded-lg border border-slate-200 px-2 py-1.5 text-[12.5px] outline-none focus:border-blue-400"
            />
            <button
              type="button" onClick={() => void post()} disabled={busy || !text.trim()} title="Post comment" aria-label="Post comment"
              className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}