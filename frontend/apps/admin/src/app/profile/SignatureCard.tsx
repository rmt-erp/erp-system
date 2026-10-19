'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, ImagePlus, Loader2, PenLine, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  emailSignatureApi,
  SIGNATURE_ACCEPT,
  SIGNATURE_MAX_BYTES,
  SIGNATURE_TYPES,
} from '@/lib/api/emailSignatureApi';

/** How wide the preview is drawn — about the size a signature has at the end of an email. */
const PREVIEW_MAX_WIDTH = 240;

const formatSize = (bytes: number | null | undefined) => {
  if (bytes == null) return '';
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

/**
 * "Email signature" — each user uploads ONE signature image (PNG / JPG). It is stored on the server and
 * can then be added to the emails this user sends. Backed by EmailSignatureController
 * (mail-settings/signature), scoped to whoever is logged in.
 */
export function SignatureCard() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['profile', 'email-signature'],
    queryFn: () => emailSignatureApi.get(),
  });

  // The image needs the Bearer token, so it is fetched as a blob and shown through an object URL.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!data?.configured) {
      setPreviewUrl(null);
      return;
    }
    let url: string | null = null;
    let cancelled = false;
    emailSignatureApi
      .getImageBlob()
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [data?.configured, data?.updatedAt]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['profile', 'email-signature'] });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => emailSignatureApi.upload(file),
    onSuccess: () => {
      invalidate();
      toast.success('Signature saved');
    },
    onError: (err: any) => toast.error(err?.message || 'Failed to save signature'),
  });

  const removeMutation = useMutation({
    mutationFn: () => emailSignatureApi.remove(),
    onSuccess: () => {
      invalidate();
      toast.success('Signature removed');
    },
    onError: (err: any) => toast.error(err?.message || 'Failed to remove signature'),
  });

  const busy = uploadMutation.isPending || removeMutation.isPending;

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so choosing the same file again still fires onChange
    if (!file) return;
    if (!SIGNATURE_TYPES.includes(file.type)) {
      toast.error('Upload your signature as a PNG or JPG image');
      return;
    }
    if (file.size > SIGNATURE_MAX_BYTES) {
      toast.error('The signature image must be 2 MB or smaller');
      return;
    }
    uploadMutation.mutate(file);
  };

  return (
    <div className="rounded-xl border bg-card p-6 card-shadow">
      <div className="mb-1 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <PenLine className="h-5 w-5 text-muted-foreground" />
          <h2 className="font-semibold">Email Signature</h2>
        </div>
        {!isLoading && data?.configured && (
          <Badge
            variant="outline"
            className="gap-1 border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-3 w-3" />
            Uploaded
          </Badge>
        )}
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Upload an image of your signature. It is added to the end of the emails you send when you choose to
        include your signature.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="space-y-4">
          <input ref={inputRef} type="file" accept={SIGNATURE_ACCEPT} onChange={handlePick} className="hidden" />

          {data?.configured && (
            <div>
              <div className="rounded-lg border bg-white p-4">
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Your email signature"
                    style={{ maxWidth: PREVIEW_MAX_WIDTH, height: 'auto' }}
                    className="block"
                  />
                ) : (
                  <div className="flex h-16 items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading preview…
                  </div>
                )}
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {data.fileName}
                {data.fileSize != null && ` · ${formatSize(data.fileSize)}`}
                {data.width != null && data.height != null && ` · ${data.width} × ${data.height} px`}
              </p>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="gap-2">
              {uploadMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              {data?.configured ? 'Replace signature' : 'Upload signature'}
            </Button>
            {data?.configured && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (window.confirm('Remove your email signature?')) removeMutation.mutate();
                }}
                disabled={busy}
                className="gap-2 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                {removeMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Remove
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            PNG or JPG, up to 2 MB. A PNG with a transparent background looks best. It is shown at about{' '}
            {PREVIEW_MAX_WIDTH}px wide in the email, so a wide, short image works well.
          </p>
        </div>
      )}
    </div>
  );
}