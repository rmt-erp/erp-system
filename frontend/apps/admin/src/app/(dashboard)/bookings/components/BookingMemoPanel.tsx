'use client';

import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Check, ClipboardCopy, Loader2, NotebookPen, Pencil, Plus, Save, Trash2, User, X } from 'lucide-react';
import { bookingMemoApi, type BookingMemo } from '@/lib/api/bookingMemoApi';
import { copyRichHtml, hasRichContent, memoToHtml, sanitizeRichHtml } from '@/lib/rich-html';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { RichHtmlStyles } from './RichHtmlStyles';
import { BookingEmailLogsPanel } from './BookingEmailLogsPanel';

// CKEditor touches window / document when it is created, so it is only ever loaded in the browser.
const RichTextEditor = dynamic(() => import('./RichTextEditor').then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="h-48 animate-pulse rounded-lg bg-slate-100" />,
});

const TITLE_MAX = 200;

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

/** A memo counts as edited when it was changed more than a few seconds after it was saved. */
const wasEdited = (m: BookingMemo) => new Date(m.updatedAt).getTime() - new Date(m.createdAt).getTime() > 5000;

/**
 * Memo tab of the booking page. A memo has a title, a rich-text body and a date. The date is not typed in: it is the
 * day the memo is saved (set by the server) and is shown read-only on the form.
 *
 * The tab opens on a TABLE of the booking's memos (date & time created, title, who created it), newest first. Clicking
 * a row opens that memo's content (with Copy / Edit / Remove); "New memo" opens the form to write one. Saving a new memo
 * returns to the table.
 *
 * The body is kept exactly as written / pasted: copy an e-mail and paste it here and its fonts, colours, tables and
 * spacing stay the same; the "Copy" button on a saved memo puts that same formatting back on the clipboard so it can be
 * pasted into the vendor-email dialog (which keeps it too). A memo can be edited afterwards (by its author or an
 * admin) to keep adding to it.
 * Backed by GET / POST / PATCH / DELETE /bookings/:id/memos (BookingMemoService).
 */
export function BookingMemoPanel({ bookingId }: { bookingId: string }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const isAdmin = useIsAdmin();
  const qc = useQueryClient();
  const queryKey = ['booking-memos', bookingId];

  // Which screen of the tab is showing: the table, the new-memo form, or one memo's content.
  const [view, setView] = useState<{ mode: 'list' } | { mode: 'new' } | { mode: 'detail'; id: string }>({ mode: 'list' });

  // The tab has two sections: the booking's memos, and the emails sent from this booking.
  const [section, setSection] = useState<'memos' | 'emails'>('memos');

  const [title, setTitle] = useState('');
  const [html, setHtml] = useState('');

  // Editing a saved memo.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editHtml, setEditHtml] = useState('');
  const [editBase, setEditBase] = useState({ title: '', html: '' });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bodyRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const { data: memos = [], isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => bookingMemoApi.list(bookingId),
    enabled: !!bookingId,
  });

  const save = useMutation({
    mutationFn: () => bookingMemoApi.create(bookingId, { title: title.trim(), text: html.trim() }),
    onSuccess: () => {
      setTitle('');
      setHtml('');
      setView({ mode: 'list' });
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Memo saved' });
    },
    onError: (e: any) => toast({ title: 'Could not save the memo', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const update = useMutation({
    mutationFn: (memoId: string) => bookingMemoApi.update(bookingId, memoId, { title: editTitle.trim(), text: editHtml.trim() }),
    onSuccess: () => {
      setEditingId(null);
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Memo updated' });
    },
    onError: (e: any) => toast({ title: 'Could not update the memo', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const remove = useMutation({
    mutationFn: (memoId: string) => bookingMemoApi.remove(bookingId, memoId),
    onSuccess: () => {
      setEditingId(null);
      setView({ mode: 'list' });
      qc.invalidateQueries({ queryKey });
      toast({ title: 'Memo removed' });
    },
    onError: (e: any) => toast({ title: 'Could not remove the memo', description: errMsg(e, 'Please try again.'), variant: 'destructive' }),
  });

  const canSave = title.trim().length > 0 && hasRichContent(html) && !save.isPending;
  const editDirty = editTitle !== editBase.title || editHtml !== editBase.html;
  const canUpdate = editTitle.trim().length > 0 && hasRichContent(editHtml) && editDirty && !update.isPending;
  const myId = (user as any)?.id as string | undefined;
  const canManage = (m: BookingMemo) => isAdmin || (!!myId && m.authorId === myId);

  const startEdit = (m: BookingMemo) => {
    if (editingId && editingId !== m.id && editDirty && !window.confirm('Discard the changes you made to the other memo?')) return;
    const body = memoToHtml(m.text);
    setEditingId(m.id);
    setEditTitle(m.title);
    setEditHtml(body);
    setEditBase({ title: m.title, html: body });
  };

  const cancelEdit = () => {
    if (editDirty && !window.confirm('Discard your changes to this memo?')) return;
    setEditingId(null);
  };

  const selected = view.mode === 'detail' ? memos.find((m) => m.id === view.id) : undefined;
  // A memo that is gone (removed elsewhere) falls back to the table instead of an empty page.
  const mode: 'list' | 'new' | 'detail' = view.mode === 'detail' && !selected ? 'list' : view.mode;

  const openMemo = (m: BookingMemo) => {
    setEditingId(null);
    setView({ mode: 'detail', id: m.id });
  };

  const openNew = () => setView({ mode: 'new' });

  const backToList = () => {
    if (mode === 'detail' && editingId && editDirty && !window.confirm('Discard your changes to this memo?')) return;
    if (mode === 'new' && (title.trim() || hasRichContent(html)) && !window.confirm('Discard this new memo?')) return;
    setEditingId(null);
    if (mode === 'new') {
      setTitle('');
      setHtml('');
    }
    setView({ mode: 'list' });
  };

  const copyMemo = async (m: BookingMemo) => {
    const ok = await copyRichHtml(sanitizeRichHtml(memoToHtml(m.text)), bodyRefs.current[m.id]);
    if (ok) {
      setCopiedId(m.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 2000);
      toast({ title: 'Memo copied', description: 'Paste it into the email box — the formatting comes with it.' });
    } else {
      toast({ title: 'Could not copy', description: 'Select the memo text and copy it with Ctrl+C instead.', variant: 'destructive' });
    }
  };

  const backButton = (label: string) => (
    <button
      type="button"
      onClick={backToList}
      className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
    >
      <ArrowLeft className="h-3.5 w-3.5" /> {label}
    </button>
  );

  return (
    <div>
      <RichHtmlStyles />
      <div className="mb-1.5 flex items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Memo</h1>
        {section === 'memos' && mode === 'list' && (
          <button
            type="button"
            onClick={openNew}
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> New memo
          </button>
        )}
      </div>
      <p className="text-slate-500 text-sm mb-6">
        Keep titled notes about this booking. Paste an email straight in and it stays exactly as it was. Each memo is dated the day it is saved,
        and can be edited later.
      </p>

      <div className="mb-5 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="tablist" aria-label="Memo sections">
        {([
          ['memos', 'Memos'],
          ['emails', 'Email Logs'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={section === key}
            onClick={() => {
              if (key === section) return;
              // Leaving a half-written memo behind for the email list would silently keep it; ask first.
              if (section === 'memos' && ((mode === 'new' && (title.trim() || hasRichContent(html))) || (mode === 'detail' && editingId && editDirty)) && !window.confirm('Discard your unsaved memo changes?')) return;
              if (section === 'memos') {
                setEditingId(null);
                setTitle('');
                setHtml('');
                setView({ mode: 'list' });
              }
              setSection(key);
            }}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
              section === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'emails' && <BookingEmailLogsPanel bookingId={bookingId} />}

      <div className={`space-y-5 max-w-5xl ${section === 'memos' ? '' : 'hidden'}`}>
        {/* ── New memo form ── */}
        {mode === 'new' && (
          <div>
            {backButton('Back to memos')}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <NotebookPen className="h-4 w-4 text-slate-400" />
                <p className="text-sm font-semibold text-slate-800">New memo</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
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
                    <span className="ml-auto text-[11px] text-slate-400">automatic</span>
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Memo</span>
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <RichTextEditor
                    value={html}
                    onChange={setHtml}
                    placeholder="Write the memo, or paste an email here…"
                    minHeight={220}
                    preserveFormatting
                    enableAiAssist={false}
                  />
                </div>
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
          </div>
        )}

        {/* ── Table of memos ── */}
        {mode === 'list' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-800">Saved memos</p>
              {memos.length > 0 && <span className="text-[11px] text-slate-400">{memos.length} memo{memos.length === 1 ? '' : 's'}</span>}
            </div>

            {isLoading && (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />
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
                <p className="mt-1 text-xs text-slate-400">Click “New memo” to add the first one.</p>
              </div>
            )}

            {!isLoading && !isError && memos.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2.5 whitespace-nowrap">Date &amp; Time</th>
                      <th className="px-4 py-2.5">Title</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Created By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memos.map((m) => (
                      <tr
                        key={m.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`Open memo ${m.title}`}
                        onClick={() => openMemo(m)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openMemo(m);
                          }
                        }}
                        className="cursor-pointer border-b border-slate-100 last:border-b-0 transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                          {formatDate(m.createdAt)} · {formatTime(m.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 break-words">{m.title}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">{m.authorName || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── One memo's content ── */}
        {mode === 'detail' && selected && (() => {
          const m = selected;
          const editing = editingId === m.id;
          return (
            <div>
              {backButton('Back to memos')}
              <article className={`rounded-2xl border bg-white p-5 shadow-sm ${editing ? 'border-slate-400' : 'border-slate-200'}`}>
                {editing ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <Pencil className="h-4 w-4 text-slate-400" />
                      <p className="text-sm font-semibold text-slate-800">Edit memo</p>
                      <span className="ml-auto text-[11px] text-slate-400">
                        Dated {formatDate(m.createdAt)} — the date does not change
                      </span>
                    </div>
                    <div>
                      <label htmlFor={`memo-title-${m.id}`} className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                        Title
                      </label>
                      <input
                        id={`memo-title-${m.id}`}
                        type="text"
                        value={editTitle}
                        maxLength={TITLE_MAX}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-slate-400"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">Memo</span>
                      <div className="overflow-hidden rounded-lg border border-slate-200">
                        <RichTextEditor
                          value={editHtml}
                          onChange={setEditHtml}
                          placeholder="Write the memo…"
                          minHeight={220}
                          preserveFormatting
                          enableAiAssist={false}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={update.isPending}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" /> Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => canUpdate && update.mutate(m.id)}
                        disabled={!canUpdate}
                        className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                      >
                        {update.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        {update.isPending ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 break-words">{m.title}</h3>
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
                          {wasEdited(m) && (
                            <span className="inline-flex items-center gap-1 italic">
                              <Pencil className="h-3 w-3" />
                              Edited {formatDate(m.updatedAt)} · {formatTime(m.updatedAt)}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          title="Copy memo (keeps the formatting)"
                          aria-label="Copy memo"
                          onClick={() => copyMemo(m)}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600"
                        >
                          {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                        </button>
                        {canManage(m) && (
                          <>
                            <button
                              type="button"
                              title="Edit memo"
                              aria-label="Edit memo"
                              onClick={() => startEdit(m)}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Remove memo"
                              aria-label="Remove memo"
                              disabled={remove.isPending}
                              onClick={() => {
                                if (window.confirm('Remove this memo?')) remove.mutate(m.id);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-500 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div
                      ref={(el) => {
                        bodyRefs.current[m.id] = el;
                      }}
                      className="rich-html mt-3"
                      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(memoToHtml(m.text)) }}
                    />
                  </>
                )}
              </article>
            </div>
          );
        })()}
      </div>
    </div>
  );
}