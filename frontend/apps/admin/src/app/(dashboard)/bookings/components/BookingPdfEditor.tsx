'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingApi, Booking } from '@/lib/api/bookingApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import {
  ImagePlus, X, ChevronDown, ChevronUp, Hotel,
  Bus, Plane, User, FileText, Activity, Loader2, Download,
} from 'lucide-react';

// ── Item type helpers ─────────────────────────────────────────────────────────

const ITEM_ICONS: Record<string, React.ReactNode> = {
  hotel:           <Hotel className="w-3 h-3" />,
  transport:       <Bus className="w-3 h-3" />,
  airline:         <Plane className="w-3 h-3" />,
  guide:           <User className="w-3 h-3" />,
  permit:          <FileText className="w-3 h-3" />,
  activity:        <Activity className="w-3 h-3" />,
  activitySupplier:<Activity className="w-3 h-3" />,
  custom:          <FileText className="w-3 h-3" />,
};

const ITEM_COLORS: Record<string, string> = {
  hotel:            'bg-violet-50 text-violet-600 border-violet-100',
  transport:        'bg-sky-50 text-sky-600 border-sky-100',
  airline:          'bg-blue-50 text-blue-600 border-blue-100',
  guide:            'bg-amber-50 text-amber-600 border-amber-100',
  permit:           'bg-rose-50 text-rose-500 border-rose-100',
  activity:         'bg-emerald-50 text-emerald-600 border-emerald-100',
  activitySupplier: 'bg-teal-50 text-teal-600 border-teal-100',
  custom:           'bg-slate-50 text-slate-500 border-slate-100',
};

/** Flatten a day's selections into a display list */
function getDayItems(day: any): Array<{ type: string; name: string; detail?: string }> {
  const items: Array<{ type: string; name: string; detail?: string }> = [];

  for (const h of day.hotelSelections ?? []) {
    const rooms = (h.rooms ?? []).map((r: any) => r.roomTypeName).join(', ');
    items.push({ type: 'hotel', name: h.vendorName, detail: rooms || undefined });
  }
  for (const t of day.transportSelections ?? []) {
    items.push({ type: 'transport', name: t.vendorName, detail: t.vehicleTypeName ?? undefined });
  }
  for (const a of day.airlineSelections ?? []) {
    items.push({ type: 'airline', name: a.vendorName, detail: a.sectorName ?? undefined });
  }
  for (const g of day.guideSelections ?? []) {
    items.push({ type: 'guide', name: g.serviceName, detail: g.roleName ?? undefined });
  }
  for (const p of day.permitSelections ?? []) {
    items.push({ type: 'permit', name: p.serviceName, detail: p.permitName ?? undefined });
  }
  for (const ac of day.activitySelections ?? []) {
    items.push({ type: 'activity', name: ac.activityName });
  }
  for (const s of day.activitySupplierSelections ?? []) {
    items.push({ type: 'activitySupplier', name: s.vendorName, detail: s.activityName ?? undefined });
  }
  for (const act of day.activities ?? []) {
    if (act.type === 'custom') {
      items.push({ type: 'custom', name: act.title });
    }
  }

  return items;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function BookingPdfEditor({ booking }: { booking: Booking }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [pdfIntro, setPdfIntro] = useState(booking.pdfIntro ?? '');
  const [pdfOutro, setPdfOutro] = useState(booking.pdfOutro ?? '');
  const [showCosting, setShowCosting] = useState(booking.showCostingInPdf);
  const [dayOverrides, setDayOverrides] = useState<Record<string, { title?: string; description?: string }>>(
    booking.pdfDayOverrides ?? {}
  );
  const [collapsedDays, setCollapsedDays] = useState<Record<number, boolean>>({});

  const coverInputRef = useRef<HTMLInputElement>(null);
  const dayInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  // ── Fetch full itinerary for rich day content ─────────────────────────────
  // Priority: use itinerarySnapshot on the booking (frozen copy at booking time).
  // If it's missing or empty, fall back to fetching the live itinerary.
  const snapshotDays: any[] = booking.itinerarySnapshot ?? [];
  const needsLiveFetch = snapshotDays.length === 0;

  const { data: liveItinerary, isLoading: itinLoading } = useQuery({
    queryKey: ['itinerary-for-pdf', booking.itineraryId],
    queryFn: () => itineraryApi.get(booking.itineraryId),
    enabled: needsLiveFetch,
  });

  const days: any[] = needsLiveFetch
    ? (liveItinerary?.days ?? [])
    : snapshotDays;

  const sortedDays = [...days].sort((a, b) => a.dayNumber - b.dayNumber);

  // ── Images ────────────────────────────────────────────────────────────────
  const { data: images, refetch: refetchImages } = useQuery({
    queryKey: ['booking-images', booking.id],
    queryFn: () => bookingApi.listImages(booking.id),
    initialData: [],
  });

  // ── PDF preview ───────────────────────────────────────────────────────────
  const { data: previewHtml, refetch: refetchPreview, isFetching: previewFetching } = useQuery({
    queryKey: ['booking-pdf-preview', booking.id],
    queryFn: () => bookingApi.getPdfPreview(booking.id),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['booking', booking.id] });
    refetchImages();
    refetchPreview();
  };

  // ── Mutations ─────────────────────────────────────────────────────────────
  const saveMutation = useMutation({
    mutationFn: () =>
      bookingApi.updatePdfContent(booking.id, {
        pdfIntro,
        pdfOutro,
        showCostingInPdf: showCosting,
        pdfDayOverrides: dayOverrides,
      }),
    onSuccess: () => {
      toast({ title: 'PDF content saved' });
      invalidate();
    },
    onError: () => toast({ title: 'Save failed', variant: 'destructive' }),
  });

  const uploadMutation = useMutation({
    mutationFn: ({ file, dayNumber }: { file: File; dayNumber: number | null }) =>
      bookingApi.uploadImage(booking.id, file, dayNumber),
    onSuccess: () => {
      toast({ title: 'Image uploaded' });
      refetchImages();
    },
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  const removeImageMutation = useMutation({
    mutationFn: (imageId: string) => bookingApi.removeImage(booking.id, imageId),
    onSuccess: () => refetchImages(),
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  const downloadMutation = useMutation({
    mutationFn: () => bookingApi.downloadPdf(booking.id, `${booking.bookingNumber}-itinerary.pdf`),
    onError: () => toast({ title: 'Download failed', variant: 'destructive' }),
  });

  const coverImage = images?.find((i) => i.dayNumber === null);

  const toggleDay = (dayNumber: number) =>
    setCollapsedDays((prev) => ({ ...prev, [dayNumber]: !prev[dayNumber] }));

  const setDayOverride = (dayNumber: number, field: 'title' | 'description', value: string) =>
    setDayOverrides((prev) => ({
      ...prev,
      [String(dayNumber)]: { ...prev[String(dayNumber)], [field]: value },
    }));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* ── Left: editor ──────────────────────────────────────────────── */}
      <div className="space-y-4">

        {/* Cover image */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cover Image</span>
            {coverImage && (
              <button
                onClick={() => removeImageMutation.mutate(coverImage.id)}
                className="text-xs text-rose-500 hover:text-rose-700 transition-colors"
              >
                Remove
              </button>
            )}
          </div>
          {coverImage ? (
            <img src={coverImage.imageUrl} className="w-full h-44 object-cover" alt="Cover" />
          ) : (
            <div
              onClick={() => coverInputRef.current?.click()}
              className="h-44 flex flex-col items-center justify-center gap-2 text-slate-300 cursor-pointer hover:bg-slate-50 transition-colors"
            >
              <ImagePlus className="w-8 h-8" />
              <span className="text-xs">Click to upload cover image</span>
            </div>
          )}
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadMutation.mutate({ file, dayNumber: null });
              e.target.value = '';
            }}
          />
          {coverImage && (
            <div className="px-4 py-2 border-t border-slate-100">
              <button
                onClick={() => coverInputRef.current?.click()}
                className="text-xs text-slate-500 hover:text-slate-700 transition-colors"
              >
                Replace image
              </button>
            </div>
          )}
        </div>

        {/* Intro */}
        <Section title="Intro / Welcome Note">
          <Textarea
            rows={4}
            value={pdfIntro}
            onChange={(e) => setPdfIntro(e.target.value)}
            placeholder="Welcome note shown at the top of the PDF…"
            className="border-slate-200 text-sm resize-none"
          />
        </Section>

        {/* Days */}
        {itinLoading ? (
          <div className="flex items-center gap-2 py-6 text-slate-400 text-sm justify-center">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading itinerary days…
          </div>
        ) : sortedDays.length === 0 ? (
          <div className="py-6 text-center text-slate-400 text-sm">
            No day content found for this itinerary.
          </div>
        ) : (
          sortedDays.map((day) => {
            const override = dayOverrides[String(day.dayNumber)] ?? {};
            const dayImages = (images ?? []).filter((i) => i.dayNumber === day.dayNumber);
            const items = getDayItems(day);
            const isCollapsed = collapsedDays[day.dayNumber] ?? false;
            const effectiveTitle = override.title ?? day.title ?? `Day ${day.dayNumber}`;
            const effectiveDescription = override.description ?? day.notes ?? '';

            return (
              <div key={day.dayNumber} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                {/* Day header */}
                <button
                  type="button"
                  onClick={() => toggleDay(day.dayNumber)}
                  className="w-full flex items-center justify-between px-4 py-3 border-b border-slate-100 hover:bg-slate-50 transition-colors text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {day.dayNumber}
                    </span>
                    <span className="text-sm font-semibold text-slate-800 truncate">{effectiveTitle}</span>
                    {items.length > 0 && (
                      <span className="text-[10px] text-slate-400">{items.length} item{items.length !== 1 ? 's' : ''}</span>
                    )}
                  </div>
                  {isCollapsed
                    ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    : <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  }
                </button>

                {!isCollapsed && (
                  <div className="px-4 py-4 space-y-4">
                    {/* Auto-fetched items from the itinerary */}
                    {items.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Itinerary Items</p>
                        <div className="flex flex-wrap gap-1.5">
                          {items.map((item, i) => (
                            <div
                              key={i}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium ${ITEM_COLORS[item.type] ?? ITEM_COLORS.custom}`}
                            >
                              {ITEM_ICONS[item.type] ?? ITEM_ICONS.custom}
                              <span>{item.name}</span>
                              {item.detail && <span className="opacity-60">· {item.detail}</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Editable title */}
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Day Title</Label>
                      <input
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 transition-colors"
                        value={override.title ?? day.title ?? ''}
                        placeholder={`Day ${day.dayNumber}`}
                        onChange={(e) => setDayOverride(day.dayNumber, 'title', e.target.value)}
                      />
                    </div>

                    {/* Editable description */}
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Description</Label>
                      <Textarea
                        rows={3}
                        value={override.description ?? day.notes ?? ''}
                        placeholder="Describe what happens on this day…"
                        onChange={(e) => setDayOverride(day.dayNumber, 'description', e.target.value)}
                        className="border-slate-200 text-sm resize-none"
                      />
                    </div>

                    {/* Day images */}
                    <div className="space-y-2">
                      <Label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Day Photos</Label>
                      <div className="flex gap-2 flex-wrap">
                        {dayImages.map((img) => (
                          <div key={img.id} className="relative group w-20 h-16 rounded-lg overflow-hidden border border-slate-200">
                            <img src={img.imageUrl} className="w-full h-full object-cover" alt="" />
                            <button
                              type="button"
                              onClick={() => removeImageMutation.mutate(img.id)}
                              className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/60 hover:bg-black/80 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => dayInputRefs.current[day.dayNumber]?.click()}
                          className="w-20 h-16 rounded-lg border-2 border-dashed border-slate-200 hover:border-slate-300 flex flex-col items-center justify-center gap-1 text-slate-300 hover:text-slate-400 transition-colors"
                        >
                          <ImagePlus className="w-4 h-4" />
                          <span className="text-[9px]">Add</span>
                        </button>
                      </div>
                      <input
                        ref={(el) => { dayInputRefs.current[day.dayNumber] = el; }}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadMutation.mutate({ file, dayNumber: day.dayNumber });
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Outro */}
        <Section title="Closing Note / Terms">
          <Textarea
            rows={4}
            value={pdfOutro}
            onChange={(e) => setPdfOutro(e.target.value)}
            placeholder="Terms, conditions, or farewell note…"
            className="border-slate-200 text-sm resize-none"
          />
        </Section>

        {/* Show costing toggle */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-800">Show cost breakdown</p>
            <p className="text-xs text-slate-400">Include pricing table in the customer PDF</p>
          </div>
          <Switch checked={showCosting} onCheckedChange={setShowCosting} />
        </div>

        {/* Save button */}
        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
        >
          {saveMutation.isPending ? (
            <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
          ) : (
            'Save & Refresh Preview'
          )}
        </button>
      </div>

      {/* ── Right: PDF preview ────────────────────────────────────────── */}
      <div className="xl:sticky xl:top-4 h-fit">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-800">PDF Preview</span>
              {previewFetching && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </div>
            <button
              type="button"
              onClick={() => downloadMutation.mutate()}
              disabled={downloadMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              {downloadMutation.isPending
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <Download className="w-3.5 h-3.5" />}
              Download PDF
            </button>
          </div>
          {previewHtml ? (
            <iframe
              srcDoc={previewHtml}
              className="w-full h-[800px] bg-white"
              title="Itinerary PDF preview"
            />
          ) : (
            <div className="h-[400px] flex items-center justify-center text-slate-300 text-sm">
              {previewFetching ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span>Generating preview…</span>
                </div>
              ) : (
                'Save content to generate preview'
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{title}</span>
      </div>
      <div className="px-4 py-4">{children}</div>
    </div>
  );
}