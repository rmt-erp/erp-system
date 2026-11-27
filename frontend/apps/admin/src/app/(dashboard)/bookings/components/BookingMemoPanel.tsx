'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Loader2, NotebookPen, Save, Trash2, User } from 'lucide-react';
import { bookingMemoApi, type BookingMemo } from '@/lib/api/bookingMemoApi';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { useIsAdmin } from '@/hooks/use-is-admin';

const TITLE_MAX = 200;
const TEXT_MAX = 10000;

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

const formatDate = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * Memo tab of the booking page. A memo has a title, a text and a date. The date is not typed in: it is the day the
 * memo is saved (set by the server) and is shown read-only on the form. Memos are listed newest first.
 * Backed by GET / POST / DELETE /bookings/:id/memos (BookingMemoService).
 */
export function BookingMemoPanel({ bookingId }: { bookingId: string }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = useIsAdmin();
  const qc = useQueryClient();
  const queryKey = ['booking-memos', bookingId];

  const [title, setTitle] = useState('');
  const [text, setText] = useState('');

  const { data: memos = [], isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => bookingMemoApi.list(bookingId),
    enabled: !!bookingId,
  });

  const save = useMutation({
    mutationFn: () => bookingMemoApi.create(bookingId, { title: title.trim(), text: text.trim() }),
    onSuccess: () => {
      setTitle('');
      setText('');
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Memo saved' });
    },
    onError: (e: any) => toast({ title: 'Could not save the memo', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const remove = useMutation({
    mutationFn: (memoId: string) => bookingMemoApi.remove(bookingId, memoId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Memo removed' });
    },
    onError: (e: any) => toast({ title: 'Could not remove the memo', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const canSave = title.trim().length > 0 && text.trim().length > 0 && !save.isPending;
  const myId = (user as any)?.id as string | undefined;
  const canRemove = (m: BookingMemo) => isAdmin || (!!myId && m.authorId === myId);

  return (
    <div>
      <h1 className="text-2xl font-semibold text-slate-900 mb-1.5">Memo</h1>
      <p className="text-slate-500 text-sm mb-6">Keep titled notes about this booking. Each memo is dated the day it is saved.</p>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
        {/* New memo */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <NotebookPen className="h-4 w-4 text-slate-400" />
            <p className="text-sm font-semibold text-slate-800">New memo</p>
          </div>

          <div>
            <label htmlFor="memo-title" className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Title
            </label>
            <input
              id="memo-title"
              type="text"
              value={title}
              maxLength={TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Late check-out requested"
              className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-slate-400"
            />
          </div>

          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Date</span>
            <div className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">
              <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
              {formatDate(new Date())}
              <span className="ml-auto text-[11px] text-slate-400">set automatically</span>
            </div>
          </div>

          <div>
            <label htmlFor="memo-text" className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Memo
            </label>
            <textarea
              id="memo-text"
              rows={7}
              value={text}
              maxLength={TEXT_MAX}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write the memo…"
              className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => canSave && save.mutate()}
              disabled={!canSave}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>

        {/* Saved memos */}
        <div className="lg:col-span-3 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-800">Saved memos</p>
            {memos.length > 0 && <span className="text-[11px] text-slate-400">{memos.length} memo{memos.length === 1 ? '' : 's'}</span>}
          </div>

          {isLoading && (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              ))}
            </div>
          )}

          {isError && !isLoading && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600">Could not load the memos.</div>
          )}

          {!isLoading && !isError && memos.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center">
              <NotebookPen className="h-7 w-7 text-slate-200" />
              <p className="mt-2 text-sm font-medium text-slate-600">No memos yet</p>
              <p className="mt-1 text-xs text-slate-400">Add the first one with the form.</p>
            </div>
          )}

          {memos.map((m) => (
            <article key={m.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 break-words">{m.title}</h3>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" />
                      {formatDate(m.createdAt)} · {formatTime(m.createdAt)}
                    </span>
                    {m.authorName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {m.authorName}
                      </span>
                    )}
                  </p>
                </div>
                {canRemove(m) && (
                  <button
                    type="button"
                    title="Remove memo"
                    aria-label="Remove memo"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm('Remove this memo?')) remove.mutate(m.id);
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-500 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-700">{m.text}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
