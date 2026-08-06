'use client';

// CKEditor 5 wrapper used by the "Edit PDF" WYSIWYG page.
//
// Requires these packages in the frontend (the old fragmented
// `@ckeditor/ckeditor5-build-classic` + `@ckeditor/ckeditor5-page-break`
// packages are DEPRECATED as of CKEditor 5 v42+ and no longer expose the
// `/src/...` deep-import paths — that's what was causing the
// "Module not found" build error):
//
//   npm uninstall @ckeditor/ckeditor5-build-classic @ckeditor/ckeditor5-page-break
//   npm install ckeditor5 @ckeditor/ckeditor5-react
//
// This uses CKEditor 5's new unified `ckeditor5` npm package. It is still
// fully free / open source under the GPL — no paid license key is needed,
// you just set `licenseKey: 'GPL'` below (this shows a small
// "Powered by CKEditor" badge in the editor footer, that's the only visible
// effect of the free tier).
//
// This component must only ever be mounted on the client (CKEditor touches
// `window`/`document` at editor-creation time) — the page that uses it
// imports it via `next/dynamic` with `{ ssr: false }`.

import { useEffect, useRef } from 'react';
import { CKEditor } from '@ckeditor/ckeditor5-react';
import {
  ClassicEditor,
  Essentials,
  Paragraph,
  Heading,
  Bold,
  Italic,
  List,
  Link,
  Table,
  TableToolbar,
  BlockQuote,
  Image,
  ImageToolbar,
  ImageStyle,
  ImageResize,
  ImageUpload,
  ImageInsert,
  ImageInsertViaUrl,
  ImageCaption,
  ImageTextAlternative,
  LinkImage,
  AutoImage,
  FileRepository,
  MediaEmbed,
  PageBreak,
} from 'ckeditor5';

import 'ckeditor5/ckeditor5.css';

interface RichTextEditorProps {
  /** Current HTML content. */
  value: string;
  /** Called with the new HTML on every edit. */
  onChange: (html: string) => void;
  /** Uploads a pasted/dropped image and resolves to its public URL. */
  onUploadImage?: (file: File) => Promise<string>;
  placeholder?: string;
  /**
   * Editable area min-height in px. Defaults to 640 (the full-page "Edit
   * PDF" document editor). Smaller compose surfaces — e.g. the itinerary
   * Send Email modal's message body — pass something shorter like 220.
   */
  minHeight?: number;
  /**
   * Trimmed toolbar for compact compose surfaces (bold/italic, alignment,
   * lists, link, image, table — no headings/page-break/media-embed, which
   * don't make sense in an email body). Defaults to the full toolbar.
   */
  compact?: boolean;
}

/** Minimal CKEditor upload adapter that proxies to the booking's image endpoint. */
class BookingImageUploadAdapter {
  private loader: any;
  private uploadFn: (file: File) => Promise<string>;

  constructor(loader: any, uploadFn: (file: File) => Promise<string>) {
    this.loader = loader;
    this.uploadFn = uploadFn;
  }

  async upload() {
    const file = await this.loader.file;
    const url = await this.uploadFn(file);
    return { default: url };
  }

  abort() {
    // No-op: uploads are small and fire-and-forget.
  }
}

export function RichTextEditor({ value, onChange, onUploadImage, placeholder, minHeight = 640, compact = false }: RichTextEditorProps) {
  // CKEditor's `data` prop only seeds the editor's INITIAL content — once
  // mounted, it's an uncontrolled component, and changing `value` again
  // (e.g. after "Regenerate from Itinerary") is silently ignored by
  // CKEditor itself. This ref holds the live editor instance so we can
  // push external value changes in imperatively via editor.setData().
  const editorInstanceRef = useRef<any>(null);
  // Tracks the last HTML *this component itself* emitted via onChange, so
  // the sync effect below can tell "value changed because the user typed"
  // (skip — already reflected in the editor, and re-applying would reset
  // the cursor/selection on every keystroke) apart from "value changed
  // because something external replaced it" (apply via setData).
  const lastEmittedValueRef = useRef(value);

  useEffect(() => {
    const editor = editorInstanceRef.current;
    if (!editor) return;
    if (value === lastEmittedValueRef.current) return; // our own edit echoing back — no-op
    if (value === editor.getData()) return; // already in sync
    editor.setData(value ?? '');
    lastEmittedValueRef.current = value;
  }, [value]);

  return (
    <div className="rte-shell" style={{ ['--rte-min-height' as any]: `${minHeight}px` }}>
      <CKEditor
        editor={ClassicEditor}
        data={value}
        config={{
          // Free/open-source (GPL) usage — no paid license key required.
          licenseKey: 'GPL',
          plugins: [
            Essentials,
            Paragraph,
            Heading,
            Bold,
            Italic,
            List,
            Link,
            Table,
            TableToolbar,
            BlockQuote,
            Image,
            ImageToolbar,
            ImageStyle,
            ImageResize,
            ImageUpload,
            ImageInsert,
            ImageInsertViaUrl,
            ImageCaption,
            ImageTextAlternative,
            LinkImage,
            AutoImage,
            FileRepository,
            MediaEmbed,
            PageBreak,
          ],
          placeholder: placeholder ?? 'Start writing the itinerary document…',
          toolbar: compact
            ? [
                'bold', 'italic', '|',
                'bulletedList', 'numberedList', '|',
                'link', 'insertTable', 'blockQuote', '|',
                'insertImage', '|',
                'undo', 'redo',
              ]
            : [
            'heading', '|',
            'bold', 'italic', '|',
            'bulletedList', 'numberedList', '|',
            'link', 'insertTable', 'blockQuote', '|',
            // Unified "Insert image" dropdown (upload from computer, or
            // paste a URL) — the WordPress "Add Media" button equivalent.
            // Once an image is in the document, clicking it opens the
            // WordPress-style floating toolbar configured under `image.
            // toolbar` below (alignment, caption, alt text, link, size).
            'insertImage', 'mediaEmbed', '|',
            'pageBreak', '|',
            'undo', 'redo',
          ],
          table: {
            contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'],
          },
          image: {
            // WordPress-style alignment set: left/right float the image and
            // wrap body text around it, center/side are block-level, "block"
            // is the plain, unstyled default (spans the content width).
            // NOTE: CKEditor5 renamed this default preset from "full" to
            // "block" in v25+ (ckeditor/ckeditor5#9545) — using the old name
            // here throws image-style-configuration-definition-invalid /
            // toolbarview-item-unavailable on every load, since "full" is no
            // longer a recognized built-in style.
            styles: {
              options: ['alignLeft', 'alignCenter', 'alignRight', 'side', 'block'],
            },
            // Percentage-based sizing, closer to WordPress's discrete
            // Thumbnail/Medium/Large/Full presets than raw pixel dragging —
            // the resize handles on the image itself still work too for
            // free-form sizing in between these.
            resizeUnit: '%',
            resizeOptions: [
              { name: 'resizeImage:original', value: null, label: 'Original' },
              { name: 'resizeImage:25', value: '25', label: '25%' },
              { name: 'resizeImage:50', value: '50', label: '50%' },
              { name: 'resizeImage:75', value: '75', label: '75%' },
            ],
            // Insert-image dropdown offers both "Upload" (wired to
            // BookingImageUploadAdapter below) and "Insert via URL" tabs —
            // the two ways WordPress's media modal lets you add an image.
            insert: {
              integrations: ['upload', 'url'],
            },
            toolbar: [
              'imageStyle:alignLeft', 'imageStyle:alignCenter', 'imageStyle:alignRight', '|',
              'imageStyle:side', 'imageStyle:block', '|',
              'toggleImageCaption', 'linkImage', 'imageTextAlternative', '|',
              'resizeImage',
            ],
          },
        }}
        onReady={(editor) => {
          editorInstanceRef.current = editor;
          if (!onUploadImage) return;
          (editor.plugins.get('FileRepository') as any).createUploadAdapter = (loader: any) =>
            new BookingImageUploadAdapter(loader, onUploadImage);
        }}
        onChange={(_event, editor) => {
          const html = editor.getData();
          lastEmittedValueRef.current = html;
          onChange(html);
        }}
      />

      <style jsx global>{`
        .rte-shell .ck-editor__editable {
          min-height: var(--rte-min-height, 640px);
          font-family: Calibri, 'Carlito', Arial, Helvetica, sans-serif;
          font-size: 11.5pt;
          line-height: 1.5;
          padding: 24px 28px;
        }
        .rte-shell .ck-editor__editable h2 {
          font-size: 15px;
          font-weight: 700;
          text-decoration: underline;
        }
        .rte-shell .ck-editor__editable h3 {
          font-size: 14px;
          font-weight: 700;
        }
        .rte-shell .ck-editor__editable table {
          border-collapse: collapse;
        }
        .rte-shell .ck-editor__editable table td,
        .rte-shell .ck-editor__editable table th {
          border: 1px solid #000;
          padding: 6px 10px;
        }
        .rte-shell .ck.ck-editor__top {
          position: sticky;
          top: 0;
          z-index: 5;
        }
        /* Manual page-break marker — shown as a clear divider while editing.
           In the exported HTML this is a <div class="page-break"> that
           pdf-body-print.css turns into a real page break in the live
           preview (and the final PDF, which uses the same stylesheet). */
        .rte-shell .ck-editor__editable .page-break {
          position: relative;
          margin: 16px 0;
          padding: 6px 0;
          text-align: center;
          border-top: 1px dashed #94a3b8;
        }
        .rte-shell .ck-editor__editable .page-break::after {
          content: 'Page break';
          position: absolute;
          top: -9px;
          left: 50%;
          transform: translateX(-50%);
          background: #fff;
          padding: 0 8px;
          font-size: 10px;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }
      `}</style>
    </div>
  );
}