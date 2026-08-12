'use client';

// Static, read-only render of the PDF's cover page (page 1) for the "Live
// Page Preview" panel on the Edit PDF screen.
//
// The real cover page is rendered server-side by a completely separate
// Puppeteer pass (BookingPdfService#buildCoverHtml) and then merged in
// front of the paginated body PDF (BookingPdfService#renderWysiwygPdfBuffer).
// PagedPdfPreview only ever paginates `bodyHtml`, so without this component
// the live preview silently skipped page 1 entirely — this mirrors
// buildCoverHtml's markup/CSS so what you see here matches the download.
//
// Sized to A4 at 96dpi (793 x 1122px) so it lines up with the Paged.js pages
// rendered directly below it.

export function CoverPagePreview({
  imageUrl,
  title,
  subtitle,
}: {
  imageUrl?: string | null;
  title?: string | null;
  subtitle?: string | null;
}) {
  return (
    <div className="flex justify-center pt-5">
      <div
        className="relative overflow-hidden bg-[#0c1420] shadow-[0_1px_3px_rgba(15,23,42,0.08),0_8px_24px_rgba(15,23,42,0.08)] rounded-[2px]"
        style={{ width: 793, height: 1122, flexShrink: 0 }}
      >
        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="Cover" className="absolute inset-0 w-full h-full object-cover" />
        )}

        {/* Header logos — matches .cover-logos in buildCoverHtml */}
        <div className="absolute top-[36px] left-0 right-0 flex items-center justify-between px-[48px] z-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pdf-assets/header-logo-left.png" alt="" className="h-[46px] object-contain" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pdf-assets/header-logo-right.png" alt="" className="h-[46px] object-contain" />
        </div>

        {/* Title block — matches .cover-text in buildCoverHtml */}
        {imageUrl && (
          <div className="absolute left-[48px] right-[48px] bottom-[100px] z-10">
            <p
              className="m-0 mb-1"
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontStyle: 'italic',
                fontSize: 26,
                color: '#6c7dfb',
                textShadow: '2px 2px 0 #fff',
              }}
            >
              {subtitle || 'Stories from our'}
            </p>
            <p
              className="m-0 uppercase"
              style={{
                fontFamily: '"Arial Black", Arial, sans-serif',
                fontWeight: 900,
                fontSize: 58,
                lineHeight: 0.95,
                color: '#f2894e',
                textShadow: '3px 3px 0 #fff',
                wordBreak: 'break-word',
              }}
            >
              {title || 'STORIES FROM OUR HIMALAYAS'}
            </p>
          </div>
        )}

        {!imageUrl && (
          <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm">
            Upload a cover photo to see page 1 here
          </div>
        )}
      </div>
    </div>
  );
}