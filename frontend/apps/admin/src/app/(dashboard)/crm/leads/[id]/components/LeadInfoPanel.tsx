'use client';

import Link from 'next/link';
import {
  Mail,
  Phone,
  MapPin,
  Users as UsersIcon,
  Calendar,
  Wallet,
  Clock,
  Flame,
  Thermometer,
  Snowflake,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { formatDateForDisplay } from '@/lib/date-format';
import {
  Lead,
  LeadStatus,
  LeadTemperature,
  LEAD_STATUS_META,
  LEAD_TEMPERATURE_META,
  LEAD_PIPELINE_STAGES,
} from '../../../../../types/lead';
import type { AppUser } from '@/lib/api/leadsApi';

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

export function LeadInfoPanel({
  lead,
  users,
  busyField,
  onTemperature,
  onStage,
  onAssign,
}: {
  lead: Lead;
  users: AppUser[];
  busyField: string | null;
  onTemperature: (t: LeadTemperature) => void;
  onStage: (s: LeadStatus) => void;
  onAssign: (userId: string) => void;
}) {
  const owner = users.find((u) => u.id === lead.assignedTo);
  const budget =
    lead.budgetMin || lead.budgetMax
      ? `${lead.currency} ${lead.budgetMin ?? '—'} – ${lead.budgetMax ?? '—'}`
      : undefined;
  const travelDates =
    lead.travelDateFrom || lead.travelDateTo
      ? `${lead.travelDateFrom ? formatDateForDisplay(lead.travelDateFrom) : '—'} to ${
          lead.travelDateTo ? formatDateForDisplay(lead.travelDateTo) : '—'
        }`
      : undefined;
  const paxCount = `${lead.adultsCount} adult${lead.adultsCount === 1 ? '' : 's'}${
    lead.childrenCount ? `, ${lead.childrenCount} child${lead.childrenCount === 1 ? '' : 'ren'}` : ''
  }${lead.infantsCount ? `, ${lead.infantsCount} infant${lead.infantsCount === 1 ? '' : 's'}` : ''}`;

  return (
    <div className="space-y-5 rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      {/* Temperature quick-switch */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Temperature</p>
        <div className="flex gap-2">
          {TEMP_OPTIONS.map((t) => {
            const meta = LEAD_TEMPERATURE_META[t.id];
            const selected = lead.temperature === t.id;
            return (
              <button
                key={t.id}
                disabled={busyField === 'temperature'}
                onClick={() => onTemperature(t.id)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition-colors disabled:opacity-50',
                  // Selected state takes on that temperature's own color
                  // (hot = red, warm = amber, cold = sky) instead of a
                  // single generic "primary" highlight for all three.
                  selected
                    ? cn(meta.bg, meta.text, meta.border)
                    : 'border-border text-muted-foreground hover:bg-muted/40',
                )}
              >
                <t.icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pipeline stage */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Pipeline Stage</p>
        <Select value={lead.status} onValueChange={(v) => onStage(v as LeadStatus)}>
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
        <Select value={lead.assignedTo ?? ''} onValueChange={onAssign}>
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
      <div className="space-y-3 border-t border-border/70 pt-4">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Lead Information</p>
        <InfoRow icon={Mail} label="Email" value={lead.email} />
        <InfoRow icon={Phone} label="Phone" value={lead.phone} />
        <InfoRow icon={MapPin} label="Destination" value={lead.destination} />
        <InfoRow icon={UsersIcon} label="Travelers" value={paxCount} />
        <InfoRow icon={Calendar} label="Travel dates" value={travelDates} />
        <InfoRow icon={Wallet} label="Budget" value={budget} />
        <InfoRow
          icon={Clock}
          label="Next follow-up"
          value={lead.nextFollowUpDate ? formatDateForDisplay(lead.nextFollowUpDate) : undefined}
        />
      </div>

      {lead.itinerary && (
        <div className="space-y-1.5 border-t border-border/70 pt-4">
          <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Linked Itinerary</p>
          <Link
            href={`/itinerary/plan/${lead.itinerary.id}`}
            target="_blank"
            className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3 text-sm transition-colors hover:bg-muted/40"
          >
            <div>
              <p className="font-medium text-foreground">{lead.itinerary.title}</p>
              <p className="text-[11px] text-muted-foreground">
                {lead.itinerary.destination ?? '—'} · {lead.itinerary.groupSize} pax
              </p>
            </div>
            <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
              {lead.itinerary.status}
            </span>
          </Link>
        </div>
      )}

      {lead.specialRequirements && (
        <div className="space-y-1.5 border-t border-border/70 pt-4">
          <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Special Requirements</p>
          <p className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground">{lead.specialRequirements}</p>
        </div>
      )}
    </div>
  );
}