'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { emailSignatureApi } from '@/lib/api/emailSignatureApi';

/**
 * "Include my signature" for every compose dialog.
 *
 * Usage in a dialog:
 *   const signature = useEmailSignatureChoice(open);          // top of the component
 *   ...send payload:  includeSignature: signature.include
 *   ...in the layout: <EmailSignatureOption signature={signature} />   (under the message editor)
 *
 * The box is ticked by default when the user has uploaded a signature (Profile → Email Signature) and
 * is disabled when they have not. The server adds the image to the email; this only sends the choice.
 * It shares its query key with the Profile page card, so uploading / removing a signature there is
 * picked up here straight away.
 */
export const EMAIL_SIGNATURE_QUERY_KEY = ['profile', 'email-signature'] as const;

export interface EmailSignatureChoice {
  /** The user has a signature on file. */
  configured: boolean;
  loading: boolean;
  /** What to send as `includeSignature` — always false when there is no signature. */
  include: boolean;
  setInclude: (value: boolean) => void;
}

export function useEmailSignatureChoice(enabled = true): EmailSignatureChoice {
  const { data, isLoading } = useQuery({
    queryKey: EMAIL_SIGNATURE_QUERY_KEY,
    queryFn: () => emailSignatureApi.get(),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
  // null = the user has not touched the box yet → default to ticked (when a signature exists).
  const [choice, setChoice] = useState<boolean | null>(null);
  const configured = !!data?.configured;
  return {
    configured,
    loading: enabled && isLoading,
    include: configured && (choice ?? true),
    setInclude: setChoice,
  };
}

export function EmailSignatureOption({
  signature,
  disabled = false,
  className = '',
}: {
  signature: EmailSignatureChoice;
  disabled?: boolean;
  className?: string;
}) {
  const { configured, loading, include, setInclude } = signature;

  // The image needs the Bearer token, so it is fetched as a blob and shown through an object URL.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!configured || !include) {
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
  }, [configured, include]);

  return (
    <div className={`rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 ${className}`}>
      <label
        className={`flex items-center gap-2 text-xs font-medium ${
          configured && !disabled ? 'cursor-pointer text-slate-700' : 'cursor-not-allowed text-slate-400'
        }`}
      >
        <input
          type="checkbox"
          className="h-3.5 w-3.5 rounded border-slate-300"
          checked={include}
          disabled={!configured || disabled}
          onChange={(e) => setInclude(e.target.checked)}
        />
        Include my signature
        {loading && <span className="font-normal text-slate-400">· checking…</span>}
      </label>

      {!loading && !configured && (
        <p className="mt-1 text-[11px] text-slate-500">
          You haven&apos;t added a signature yet.{' '}
          <Link href="/profile" target="_blank" rel="noopener noreferrer" className="font-medium text-sky-700 hover:underline">
            Add one in Profile → Email Signature
          </Link>
        </p>
      )}

      {include && previewUrl && (
        <div className="mt-2 rounded-md border border-dashed border-slate-200 bg-white p-2">
          <p className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">Added at the end of the email</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Your email signature" className="max-h-16 max-w-[240px] object-contain" />
        </div>
      )}
    </div>
  );
}