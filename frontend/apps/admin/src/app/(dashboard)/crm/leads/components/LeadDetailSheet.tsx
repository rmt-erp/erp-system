'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  Mail,
  Phone,
  MapPin,
  Users as UsersIcon,
  Calendar,
  Wallet,
  Pencil,
  ArrowRightCircle,
  Flame,
  Thermometer,
  Snowflake,
  Clock,
  PhoneCall,
  FileText,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDateForDisplay } from '@/lib/date-format';
import {
  Lead,
  LeadStatus,
  LeadTemperature,
  LEAD_STATUS_META,
  LEAD_PIPELINE_STAGES,
  leadFullName,
} from '../../../../types/lead';
import { TemperatureBadge, StatusBadge, SourceBadge } from './Badges';
import { leadsApi, convertLeadToCustomer, type AppUser } from '@/lib/api/leadsApi';
import { TimelineFeed } from '../../components/TImeLIneFeed';

const TEMP_OPTIONS: { id: LeadTemperature; label: string; icon: React.ElementType }[] = [
  { id: LeadTemperature.HOT, label: 'Hot', icon: Flame },
  { id: LeadTemperature.WARM, label: 'Warm', icon: Thermometer },
  { id: LeadTemperature.COLD, label: 'Cold', icon: Snowflake },
];

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value?: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
        <div className="truncate text-foreground">{value}</div>
      </div>
    </div>
  );
}

export function LeadDetailSheet({
  open,
  onOpenChange,
  lead,
  users,
  onEdit,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead | null;
  users: AppUser[];
  onEdit: (lead: Lead) => void;
  onChanged: (lead: Lead) => void;
}) {
  const { toast } = useToast();
  const [current, setCurrent] = useState<Lead | null>(lead);
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [converting, setConverting] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);

  useEffect(() => setCurrent(lead), [lead]);
  useEffect(() => {
    if (open) setNote('');
  }, [open, lead?.id]);

  if (!current) return null;

  const owner = users.find((u) => u.id === current.assignedTo);

  const applyUpdate = (updated: Lead) => {
    setCurrent(updated);
    onChanged(updated);
  };

  const handleTemperature = async (temperature: LeadTemperature) => {
    if (temperature === current.temperature) return;
    setBusyField('temperature');
    try {
      const updated = await leadsApi.update(current.id, { temperature });
      applyUpdate(updated);
      toast({ title: `Marked as ${temperature}` });
    } catch (e: any) {
      toast({ title: 'Failed to update temperature', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyField(null);
    }
  };

  const handleStage = async (status: LeadStatus) => {
    if (status === current.status) return;
    setBusyField('status');
    try {
      const updated = await leadsApi.updateStatus(current.id, status);
      applyUpdate(updated);
      toast({ title: `Stage moved to ${LEAD_STATUS_META[status].label}` });
    } catch (e: any) {
      toast({ title: 'Failed to update stage', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyField(null);
    }
  };

  const handleAssign = async (userId: string) => {
    setBusyField('assign');
    try {
      const updated = await leadsApi.assign(current.id, userId);
      applyUpdate(updated);
      toast({ title: 'Lead assigned' });
    } catch (e: any) {
      toast({ title: 'Failed to assign lead', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyField(null);
    }
  };

  const handleSaveNote = async () => {
    if (!note.trim()) return;
    setSavingNote(true);
    try {
      const combined = current.notes ? `${current.notes}\n\n${note.trim()}` : note.trim();
      const updated = await leadsApi.update(current.id, { notes: combined });
      applyUpdate(updated);
      setNote('');
      toast({ title: 'Note added' });
    } catch (e: any) {
      toast({ title: 'Failed to add note', description: e?.message, variant: 'destructive' });
    } finally {
      setSavingNote(false);
    }
  };

  const handleConvert = async () => {
    setConverting(true);
    try {
      const updated = await convertLeadToCustomer(current);
      applyUpdate(updated);
      toast({ title: 'Lead converted to customer' });
    } catch (e: any) {
      toast({
        title: 'Failed to convert lead',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setConverting(false);
    }
  };

  const isConverted = !!current.convertedToCustomerId;
  const budget =
    current.budgetMin || current.budgetMax
      ? `${current.currency} ${current.budgetMin ?? '—'} – ${current.budgetMax ?? '—'}`
      : undefined;
  const travelDates =
    current.travelDateFrom || current.travelDateTo
      ? `${current.travelDateFrom ? formatDateForDisplay(current.travelDateFrom) : '—'} to ${
          current.travelDateTo ? formatDateForDisplay(current.travelDateTo) : '—'
        }`
      : undefined;
  const paxCount = `${current.adultsCount} adult${current.adultsCount === 1 ? '' : 's'}${
    current.childrenCount ? `, ${current.childrenCount} child${current.childrenCount === 1 ? '' : 'ren'}` : ''
  }${current.infantsCount ? `, ${current.infantsCount} infant${current.infantsCount === 1 ? '' : 's'}` : ''}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <div className="flex items-start justify-between gap-3 pr-8">
            <div className="min-w-0">
              <SheetTitle className="truncate">{leadFullName(current)}</SheetTitle>
              <SheetDescription>{current.leadNumber}</SheetDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => onEdit(current)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
            </Button>
          </div>
        </SheetHeader>

        <div className="space-y-6 px-4 pb-4">
          {/* Status row */}
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={current.status} />
            <TemperatureBadge temperature={current.temperature} />
            <SourceBadge source={current.source} />
            {isConverted && (
              <Link
                href={`/crm/customers/${current.convertedToCustomerId}`}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
              >
                Converted — view customer profile →
              </Link>
            )}
          </div>

          {/* Temperature quick-switch */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Temperature</p>
            <div className="flex gap-2">
              {TEMP_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  disabled={busyField === 'temperature'}
                  onClick={() => handleTemperature(t.id)}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition-colors disabled:opacity-50',
                    current.temperature === t.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-muted/40',
                  )}
                >
                  <t.icon className="h-3.5 w-3.5" /> {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pipeline stage */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Pipeline Stage</p>
            <Select value={current.status} onValueChange={(v) => handleStage(v as LeadStatus)}>
              <SelectTrigger className="w-full" disabled={busyField === 'status'}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAD_PIPELINE_STAGES.map((s) => (
                  <SelectItem key={s} value={s}>{LEAD_STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Assigned to */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Assigned To</p>
            <Select value={current.assignedTo ?? ''} onValueChange={handleAssign}>
              <SelectTrigger className="w-full" disabled={busyField === 'assign'}>
                <SelectValue placeholder={owner ? `${owner.firstName} ${owner.lastName}` : 'Unassigned'} />
              </SelectTrigger>
              <SelectContent>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.firstName} {u.lastName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Contact + inquiry details */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/20 p-3.5 sm:grid-cols-2">
            <InfoRow icon={Mail} label="Email" value={current.email} />
            <InfoRow icon={Phone} label="Phone" value={current.phone} />
            <InfoRow icon={MapPin} label="Destination" value={current.destination} />
            <InfoRow icon={UsersIcon} label="Travelers" value={paxCount} />
            <InfoRow icon={Calendar} label="Travel dates" value={travelDates} />
            <InfoRow icon={Wallet} label="Budget" value={budget} />
            <InfoRow icon={Clock} label="Next follow-up" value={current.nextFollowUpDate ? formatDateForDisplay(current.nextFollowUpDate) : undefined} />
          </div>

          {current.itinerary && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Linked Itinerary</p>
              <Link
                href={`/itinerary/plan/${current.itinerary.id}`}
                target="_blank"
                className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/40"
              >
                <div>
                  <p className="font-medium text-foreground">{current.itinerary.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {current.itinerary.destination ?? '—'} · {current.itinerary.groupSize} pax
                  </p>
                </div>
                <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
                  {current.itinerary.status}
                </span>
              </Link>
            </div>
          )}

          {current.specialRequirements && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Special Requirements</p>
              <p className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground">{current.specialRequirements}</p>
            </div>
          )}

          {/* Notes timeline */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Notes & Activity</p>
            {current.notes ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm whitespace-pre-wrap text-foreground">
                {current.notes}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No notes yet.</p>
            )}
            <div className="flex items-start gap-2 pt-1">
              <Textarea
                rows={2}
                placeholder="Log a call outcome or a general note…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={handleSaveNote} disabled={savingNote || !note.trim()}>
                <PhoneCall className="mr-1.5 h-3.5 w-3.5" />
                {savingNote ? 'Saving…' : 'Add note'}
              </Button>
            </div>
          </div>

          {/* Unified task/call/email timeline — shared with the Customer 360 page */}
          <div className="border-t border-border/70 pt-5">
            <TimelineFeed entityType="lead" entityId={current.id} compact />
          </div>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Link href={`/crm/quotations/new?leadId=${current.id}`}>
            <Button variant="outline">
              <FileText className="mr-1.5 h-4 w-4" />
              New quotation
            </Button>
          </Link>
          <Button onClick={handleConvert} disabled={converting || isConverted}>
            <ArrowRightCircle className="mr-1.5 h-4 w-4" />
            {isConverted ? 'Already converted' : converting ? 'Converting…' : 'Convert to Customer'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}