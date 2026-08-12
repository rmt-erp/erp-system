'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Mail, Eye, EyeOff, Send, Unlink, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { gmailSettingsApi } from '@/lib/api/gmailSettingsApi';

/**
 * "Send email as me" — lets this user connect their own Gmail account (via
 * an App Password, not their normal login password) so every email this app
 * sends on their behalf — Itinerary "Send Email", Booking "Send Email" —
 * goes out FROM their own Gmail address instead of one shared system
 * mailbox. Backed by GmailSettingsController (mail-settings/gmail),
 * scoped to whoever's logged in.
 */
export function GmailSenderCard() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['profile', 'gmail-sender'],
    queryFn: () => gmailSettingsApi.get(),
  });

  const [gmailAddress, setGmailAddress] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Prefill the address once we know it (handy when the user is just
  // rotating their App Password); the password field always starts blank —
  // it's write-only, the server never sends it back.
  useEffect(() => {
    if (data?.gmailAddress) setGmailAddress(data.gmailAddress);
  }, [data?.gmailAddress]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['profile', 'gmail-sender'] });

  const saveMutation = useMutation({
    mutationFn: () => gmailSettingsApi.save({ gmailAddress: gmailAddress.trim(), appPassword: appPassword.trim() }),
    onSuccess: () => {
      setAppPassword('');
      setShowPassword(false);
      invalidate();
      toast.success('Gmail connected — emails will now be sent from this address');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to connect Gmail'),
  });

  const disconnectMutation = useMutation({
    mutationFn: () => gmailSettingsApi.disconnect(),
    onSuccess: () => {
      setAppPassword('');
      invalidate();
      toast.success('Gmail disconnected');
    },
    onError: () => toast.error('Failed to disconnect Gmail'),
  });

  const canSave = gmailAddress.trim().length > 3 && appPassword.trim().length >= 16;

  return (
    <div className="rounded-xl border bg-card p-6 card-shadow">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <Send className="h-5 w-5 text-muted-foreground" />
          <h2 className="font-semibold">Send email as me</h2>
        </div>
        {!isLoading && data?.configured && (
          <Badge
            variant="outline"
            className="border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1"
          >
            <CheckCircle2 className="h-3 w-3" />
            Connected
          </Badge>
        )}
      </div>
      <p className="text-sm text-muted-foreground mb-6">
        Connect your own Gmail account so itinerary and booking emails you send go out from your own
        address, not a shared inbox. Recipients will see this as the &quot;From&quot; address.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="space-y-4">
          {data?.configured && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 rounded-lg px-3 py-2">
              <Mail className="h-4 w-4" />
              Currently sending as <span className="font-medium text-foreground">{data.gmailAddress}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1.5">Gmail address</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="email"
                value={gmailAddress}
                onChange={(e) => setGmailAddress(e.target.value)}
                placeholder="you@gmail.com"
                className="pl-9"
                autoComplete="off"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Gmail App Password</label>
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                placeholder={data?.configured ? 'Enter a new App Password to replace the current one' : 'abcd efgh ijkl mnop'}
                className="pr-9"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              Not your normal Gmail password. Generate one at{' '}
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-foreground"
              >
                myaccount.google.com/apppasswords
              </a>{' '}
              (requires 2-Step Verification to be turned on for your Google Account). Stored securely on the
              server and never shown again in full.
            </p>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button onClick={() => saveMutation.mutate()} disabled={!canSave || saveMutation.isPending} className="gap-2">
              {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {data?.configured ? 'Update' : 'Connect Gmail'}
            </Button>
            {data?.configured && (
              <Button
                type="button"
                variant="outline"
                onClick={() => disconnectMutation.mutate()}
                disabled={disconnectMutation.isPending}
                className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200 gap-2"
              >
                {disconnectMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlink className="h-3.5 w-3.5" />
                )}
                Disconnect
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}