'use client';

import { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';

interface CoverPageEditorProps {
  coverImageUrl?: string | null;
  coverTitle: string;
  coverSubtitle: string;
  onChangeCoverTitle: (v: string) => void;
  onChangeCoverSubtitle: (v: string) => void;
  onUploadCoverImage: (file: File) => void;
  onRemoveCoverImage: () => void;
  isUploading?: boolean;
}

/**
 * Page 1 of the document: a full-bleed cover photo with the Royal Mountain
 * Travel / Travelife logos and an editable headline overlaid — matching the
 * source Word template exactly. No header/footer band here (same as the
 * template's title page). Title/subtitle are plain contentEditable spans so
 * this stays a single-line WYSIWYG edit, no need for a full rich-text editor.
 */
export function CoverPageEditor({
  coverImageUrl,
  coverTitle,
  coverSubtitle,
  onChangeCoverTitle,
  onChangeCoverSubtitle,
  onUploadCoverImage,
  onRemoveCoverImage,
  isUploading,
}: CoverPageEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cover Page</span>
        {coverImageUrl && (
          <button
            type="button"
            onClick={onRemoveCoverImage}
            className="text-[11px] text-rose-500 hover:text-rose-600 font-medium flex items-center gap-1"
          >
            <X className="w-3 h-3" /> Remove photo
          </button>
        )}
      </div>

      <div
        className="relative w-full bg-[#0c1420] flex items-end"
        style={{ aspectRatio: '210 / 297' }}
      >
        {coverImageUrl ? (
          <img src={coverImageUrl} alt="Cover" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-slate-300 transition-colors"
          >
            <ImagePlus className="w-8 h-8" />
            <span className="text-sm">{isUploading ? 'Uploading…' : 'Click to upload cover photo'}</span>
          </button>
        )}

        {/* Header logos */}
        <div className="absolute top-[4%] left-0 right-0 flex items-center justify-between px-[6%] z-10">
          <img src="/pdf-assets/header-logo-left.png" alt="" className="h-[5%] min-h-[18px] object-contain" />
          <img src="/pdf-assets/header-logo-right.png" alt="" className="h-[5%] min-h-[18px] object-contain" />
        </div>

        {/* Editable overlay title */}
        {coverImageUrl && (
          <div className="relative z-10 w-full px-[6%] pb-[9%]">
            <div
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => onChangeCoverSubtitle(e.currentTarget.textContent ?? '')}
              className="outline-none cursor-text"
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontStyle: 'italic',
                fontSize: 'clamp(14px, 3.2vw, 26px)',
                color: '#6c7dfb',
                textShadow: '1.5px 1.5px 0 #fff',
                marginBottom: 2,
              }}
            >
              {coverSubtitle}
            </div>
            <div
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => onChangeCoverTitle(e.currentTarget.textContent ?? '')}
              className="outline-none cursor-text uppercase"
              style={{
                fontFamily: '"Arial Black", Arial, sans-serif',
                fontWeight: 900,
                fontSize: 'clamp(22px, 6.4vw, 52px)',
                lineHeight: 0.95,
                color: '#f2894e',
                textShadow: '2px 2px 0 #fff',
              }}
            >
              {coverTitle}
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadCoverImage(file);
            e.target.value = '';
          }}
        />
      </div>

      {coverImageUrl && (
        <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">Click the title or kicker text on the photo to edit it</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-[11px] text-slate-500 hover:text-slate-700 font-medium"
          >
            Replace photo
          </button>
        </div>
      )}
    </div>
  );
}