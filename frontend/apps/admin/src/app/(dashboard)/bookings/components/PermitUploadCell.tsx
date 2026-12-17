"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Upload, Download, Trash2, Eye, Loader2, ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  PERMIT_FILE_ACCEPT,
  PERMIT_FILE_MAX_BYTES,
  PERMIT_FILE_TYPES,
  PERMIT_MAX_FILES_PER_LINE,
  PERMIT_MAX_FILES_PER_UPLOAD,
  type PermitFile,
} from "@/lib/api/bookingPermitApi";

/** "1.2 MB" / "340 KB" */
function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatUploadedOn(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Kathmandu",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Viewer for ALL files of ONE permit: a list on the left (name, size, who / when), a preview of the selected file on
 * the right (PDF or image, fetched with the user's token), and Download / Remove per file. Whoever may upload
 * (canUpload) can also add more files from here.
 */
function PermitViewerDialog({
  open,
  onOpenChange,
  title,
  files,
  canUpload,
  uploading,
  removingId,
  onPickFiles,
  onRemove,
  onDownload,
  fetchBlob,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  files: PermitFile[];
  canUpload: boolean;
  uploading: boolean;
  removingId: string | null;
  onPickFiles: () => void;
  onRemove: (file: PermitFile) => void;
  onDownload: (file: PermitFile) => void;
  fetchBlob: (file: PermitFile) => Promise<Blob>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);
  const [previewState, setPreviewState] = useState<"idle" | "loading" | "error">("idle");

  // Keep a valid file selected: the first one when opened, a neighbour after the selected one is removed.
  useEffect(() => {
    if (!open) return;
    if (files.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !files.some((f) => f.id === selectedId)) setSelectedId(files[0].id);
  }, [open, files, selectedId]);

  const selected = files.find((f) => f.id === selectedId) ?? null;
  const selectedFileId = selected?.id ?? null;

  // Load the selected file as a blob URL (revoked when the selection changes or the dialog closes).
  useEffect(() => {
    if (!open || !selected) {
      setPreview(null);
      setPreviewState("idle");
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setPreview(null);
    setPreviewState("loading");
    fetchBlob(selected)
      .then((blob) => {
        if (cancelled) return;
        const shown = new Blob([blob], { type: selected.mime || blob.type });
        objectUrl = URL.createObjectURL(shown);
        setPreview({ url: objectUrl, mime: shown.type });
        setPreviewState("idle");
      })
      .catch(() => {
        if (!cancelled) setPreviewState("error");
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedFileId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl gap-3 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Permit files — {title}</DialogTitle>
          <DialogDescription>
            {files.length} {files.length === 1 ? "file" : "files"} uploaded for this permit. Select a file to view it.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 gap-3 md:grid-cols-[280px_1fr]">
          <div className="flex min-h-0 flex-col gap-2">
            <ul className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
              {files.length === 0 && <li className="rounded-md border border-dashed border-slate-200 p-3 text-xs text-slate-400">No files uploaded yet.</li>}
              {files.map((f) => {
                const active = f.id === selectedId;
                const when = formatUploadedOn(f.uploadedAt);
                return (
                  <li key={f.id} className={`rounded-md border p-2 ${active ? "border-rose-300 bg-rose-50" : "border-slate-200 bg-white"}`}>
                    <button type="button" onClick={() => setSelectedId(f.id)} className="block w-full text-left">
                      <div className="truncate text-xs font-semibold text-slate-800" title={f.name}>
                        {f.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {[formatFileSize(f.size), when, f.uploadedByName ? `by ${f.uploadedByName}` : null].filter(Boolean).join(" · ")}
                      </div>
                    </button>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onDownload(f)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Download className="size-3" /> Download
                      </button>
                      {canUpload && (
                        <button
                          type="button"
                          disabled={removingId === f.id}
                          onClick={() => {
                            if (window.confirm(`Remove "${f.name}"?`)) onRemove(f);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          {removingId === f.id ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />} Remove
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {canUpload && (
              <button
                type="button"
                onClick={onPickFiles}
                disabled={uploading}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-white px-2.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-60"
              >
                {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                Add more files
              </button>
            )}
          </div>

          <div className="flex h-[55vh] min-h-[260px] flex-col overflow-hidden rounded-md border border-slate-200 bg-slate-50">
            {selected && preview && (
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
                <span className="truncate text-xs font-medium text-slate-700">{selected.name}</span>
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-rose-700 hover:underline"
                >
                  <ExternalLink className="size-3" /> Open in new tab
                </a>
              </div>
            )}
            <div className="flex min-h-0 flex-1 items-center justify-center">
              {!selected ? (
                <span className="text-xs text-slate-400">Nothing to preview</span>
              ) : previewState === "loading" ? (
                <Loader2 className="size-5 animate-spin text-slate-400" />
              ) : previewState === "error" ? (
                <span className="px-4 text-center text-xs text-rose-600">Could not load this file. Try Download instead.</span>
              ) : preview && preview.mime.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.url} alt={selected.name} className="max-h-full max-w-full object-contain" />
              ) : preview ? (
                <iframe src={`${preview.url}#toolbar=1&navpanes=0&view=FitH`} title={selected.name} className="size-full border-0 bg-white" />
              ) : null}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Permit-upload cell of ONE permit line. Whoever may work the Permit band (Permit department, Admin, or someone
 * assigned a Permit task) uploads one or MORE files — PDF or image — and can add more or remove any of them;
 * everyone else who can open the booking can view and download all of them.
 */
export function PermitUploadCell({
  files,
  title,
  canUpload,
  uploading,
  removingId,
  onUpload,
  onRemove,
  onDownload,
  fetchBlob,
}: {
  files: PermitFile[];
  /** Short label of the permit, shown in the viewer's heading. */
  title: string;
  canUpload: boolean;
  uploading: boolean;
  removingId: string | null;
  onUpload: (files: File[]) => void;
  onRemove: (file: PermitFile) => void;
  onDownload: (file: PermitFile) => void;
  fetchBlob: (file: PermitFile) => Promise<Blob>;
}) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = ""; // so picking the same files again still fires onChange
    if (picked.length === 0) return;
    if (picked.length > PERMIT_MAX_FILES_PER_UPLOAD) {
      toast({ title: "Too many files", description: `Upload at most ${PERMIT_MAX_FILES_PER_UPLOAD} files at a time.`, variant: "destructive" });
      return;
    }
    if (files.length + picked.length > PERMIT_MAX_FILES_PER_LINE) {
      toast({ title: "Too many files", description: `A permit can hold at most ${PERMIT_MAX_FILES_PER_LINE} files.`, variant: "destructive" });
      return;
    }
    const bad = picked.find((f) => !PERMIT_FILE_TYPES.includes(f.type));
    if (bad) {
      toast({ title: "Unsupported file", description: `"${bad.name}" must be a PDF, JPG, PNG or WEBP file.`, variant: "destructive" });
      return;
    }
    const big = picked.find((f) => f.size > PERMIT_FILE_MAX_BYTES);
    if (big) {
      toast({ title: "File too large", description: `"${big.name}" is over 10 MB.`, variant: "destructive" });
      return;
    }
    onUpload(picked);
  };

  const iconBtn =
    "inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-xs hover:bg-slate-50 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="flex items-center gap-1.5">
      {canUpload && <input ref={inputRef} type="file" multiple accept={PERMIT_FILE_ACCEPT} onChange={pick} className="hidden" tabIndex={-1} />}

      {files.length > 0 ? (
        <>
          <button
            type="button"
            onClick={() => setViewerOpen(true)}
            title="View all uploaded files of this permit"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <Eye className="size-3.5 shrink-0" />
            View files ({files.length})
          </button>
          {canUpload && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              title="Add more files"
              aria-label="Add more files"
              className={iconBtn}
            >
              {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
            </button>
          )}
        </>
      ) : canUpload ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          title="Upload the permit files — one or several (PDF, JPG, PNG or WEBP, up to 10 MB each)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-300 bg-white px-2.5 text-[11px] font-semibold text-rose-800 shadow-xs hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5 shrink-0" />}
          Upload permit
        </button>
      ) : (
        <span className="text-[11px] text-slate-400" title="No permit file has been uploaded yet">
          Not uploaded
        </span>
      )}

      <PermitViewerDialog
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        title={title}
        files={files}
        canUpload={canUpload}
        uploading={uploading}
        removingId={removingId}
        onPickFiles={() => inputRef.current?.click()}
        onRemove={onRemove}
        onDownload={onDownload}
        fetchBlob={fetchBlob}
      />
    </div>
  );
}