'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, MapPin, Users, CalendarClock, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Can } from '@/components/can';
import { usePermission } from '@/hooks/use-permission';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { itineraryCommentApi, type LockRequestSummary } from '@/lib/api/itineraryCommentApi';

const STATUS_STYLES: Record<LockRequestSummary['status'], string> = {
  pending: 'bg-amber-50 text-amber-600 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  declined: 'bg-rose-50 text-rose-500 border-rose-200',
};

const STATUS_LABEL: Record<LockRequestSummary['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
};

function timeAgo(iso: string | null): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/**
 * Dashboard "Verify & Lock Requests" widget — surfaces the
 * request-lock/lock/decline workflow (ItineraryService#requestLock /
 * #lockItinerary / #declineLockRequest) at a glance on login, instead of
 * requiring everyone to dig through the bell icon or stumble onto a
 * specific itinerary.
 *
 * Reviewers (itinerary.unlock — Super Admin/Admin/Sales Manager/other
 * *_manager roles) see every request across the team and can Approve
 * (locks it) or Decline (sends it back with an optional note) right here.
 * Everyone else just sees their own requests and how they were resolved —
 * the backend scopes this automatically (see ItineraryService#listLockRequests),
 * so this component doesn't need to re-derive that scoping itself.
 */
export function ItineraryRequestsWidget() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const canReview = usePermission('itinerary.unlock');
  const [declineTarget, setDeclineTarget] = useState<LockRequestSummary | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ['itinerary-lock-requests'],
    queryFn: () => itineraryCommentApi.listLockRequests(10),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const refetch = () => qc.invalidateQueries({ queryKey: ['itinerary-lock-requests'] });

  const handleApprove = async (req: LockRequestSummary) => {
    setBusyId(req.id);
    try {
      await itineraryApi.lock(req.id);
      toast({ title: 'Itinerary verified & locked', description: req.title });
      refetch();
    } catch (e: any) {
      toast({
        title: 'Could not lock itinerary',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async () => {
    if (!declineTarget) return;
    setBusyId(declineTarget.id);
    try {
      await itineraryCommentApi.declineLockRequest(declineTarget.id, declineReason.trim() || undefined);
      toast({ title: 'Request declined', description: declineTarget.title });
      setDeclineTarget(null);
      setDeclineReason('');
      refetch();
    } catch (e: any) {
      toast({
        title: 'Could not decline request',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Can permission="itinerary.view">
      <div className="card-enter overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border/70 bg-muted/20 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">
              {canReview ? 'Verify & Lock Requests' : 'My Verify & Lock Requests'}
            </h2>
            {!isLoading && requests.some((r) => r.status === 'pending') && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                {requests.filter((r) => r.status === 'pending').length} pending
              </span>
            )}
          </div>
        </div>

        <div className="p-5">
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-16 w-full animate-pulse rounded-xl bg-muted/60" />
              ))}
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
              <ShieldCheck className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                {canReview ? 'No Verify & Lock requests yet.' : "You haven't requested Verify & Lock on anything yet."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:border-border hover:bg-muted/40"
                >
                  <Link href={`/itinerary/plan/${req.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{req.title || 'Untitled itinerary'}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {req.destination || '—'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {req.groupSize} PAX
                        </span>
                        <span className="flex items-center gap-1">
                          <CalendarClock className="h-3 w-3" />
                          {canReview ? `${req.requestedByName ?? 'Someone'} · ` : ''}
                          {timeAgo(req.requestedAt)}
                        </span>
                      </div>
                      {req.status === 'declined' && req.declineReason && (
                        <p className="mt-1 truncate text-xs text-rose-500">"{req.declineReason}"</p>
                      )}
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline" className={cn('capitalize', STATUS_STYLES[req.status])}>
                      {STATUS_LABEL[req.status]}
                    </Badge>

                    {canReview && req.status === 'pending' && (
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          disabled={busyId === req.id}
                          onClick={() => handleApprove(req)}
                        >
                          <Check className="mr-1 h-3 w-3" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          disabled={busyId === req.id}
                          onClick={() => setDeclineTarget(req)}
                        >
                          <X className="mr-1 h-3 w-3" /> Decline
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Dialog open={!!declineTarget} onOpenChange={(open) => !open && setDeclineTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline "{declineTarget?.title}"?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Optionally tell {declineTarget?.requestedByName ?? 'the requester'} what needs to change before it's ready to lock.
          </p>
          <Textarea
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="e.g. Please double-check the Day 3 hotel pricing before resubmitting."
            rows={3}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclineTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={busyId === declineTarget?.id} onClick={handleDecline}>
              Decline request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}