'use client';

// Renders the CKEditor body HTML as real, paginated A4 sheets — using Paged.js
// (a CSS Paged Media polyfill) so the office sees actual page breaks with the
// Royal Mountain Travel / Travelife header and the destination-photo footer
// strip repeating on every page, live, as they type. This mirrors exactly
// what booking-pdf.service.ts renders server-side for the real PDF (same
// margins, same header/footer bands) — just running in the browser instead
// of Puppeteer.
//
// Requires: npm install pagedjs

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

export function PagedPdfPreview({ html }: { html: string }) {
  const targetRef = useRef<HTMLDivElement>(null);
  const [isPaginating, setIsPaginating] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (!targetRef.current) return;
      setIsPaginating(true);
      try {
        const { Previewer } = await import('pagedjs');
        if (cancelled || !targetRef.current) return;
        targetRef.current.innerHTML = '';
        const previewer = new Previewer();
        await previewer.preview(
          html && html.trim() ? html : '<p style="color:#94a3b8">Start typing on the left to see the paginated document here…</p>',
          ['/pdf-assets/pdf-body-print.css'],
          targetRef.current,
        );
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Paged.js pagination failed', err);
      } finally {
        if (!cancelled) setIsPaginating(false);
      }
    }, 500); // debounce so we don't re-paginate on every keystroke

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [html]);

  return (
    <div className="relative">
      {isPaginating && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 bg-white/90 border border-slate-200 rounded-full px-2.5 py-1 text-[10px] text-slate-500 shadow-sm">
          <Loader2 className="w-3 h-3 animate-spin" />
          Repaginating…
        </div>
      )}
      <div ref={targetRef} className="pagedjs-target" />

      <style jsx global>{`
        .pagedjs-target .pagedjs_pages {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
          padding: 20px 0 40px;
        }
        .pagedjs-target .pagedjs_page {
          background: white;
          box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08), 0 8px 24px rgba(15, 23, 42, 0.08);
          border-radius: 2px;
        }
      `}</style>
    </div>
  );
}