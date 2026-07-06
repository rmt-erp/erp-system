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

export function RichTextEditor({ value, onChange, onUploadImage, placeholder }: RichTextEditorProps) {
  return (
    <div className="rte-shell">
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
            FileRepository,
            MediaEmbed,
            PageBreak,
          ],
          placeholder: placeholder ?? 'Start writing the itinerary document…',
          toolbar: [
            'heading', '|',
            'bold', 'italic', '|',
            'bulletedList', 'numberedList', '|',
            'link', 'insertTable', 'blockQuote', '|',
            'imageUpload', 'mediaEmbed', '|',
            'pageBreak', '|',
            'undo', 'redo',
          ],
          table: {
            contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'],
          },
        }}
        onReady={(editor) => {
          if (!onUploadImage) return;
          (editor.plugins.get('FileRepository') as any).createUploadAdapter = (loader: any) =>
            new BookingImageUploadAdapter(loader, onUploadImage);
        }}
        onChange={(_event, editor) => onChange(editor.getData())}
      />

      <style jsx global>{`
        .rte-shell .ck-editor__editable {
          min-height: 640px;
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