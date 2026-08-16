'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Mail, Phone, MapPin } from 'lucide-react';
import { Lead, LeadStatus, LEAD_STATUS_META, LEAD_PIPELINE_STAGES, leadFullName } from '../../../../types/lead';
import { TemperatureBadge } from './Badges';
import type { AppUser } from '@/lib/api/leadsApi';
import { formatDateForDisplay } from '@/lib/date-format';

function LeadCard({
  lead,
  users,
  onOpen,
  onDragStart,
}: {
  lead: Lead;
  users: AppUser[];
  onOpen: () => void;
  onDragStart: (e: React.DragEvent) => void;
}) {
  const owner = users.find((u) => u.id === lead.assignedTo);
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onOpen}
      className="cursor-grab space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">{leadFullName(lead)}</div>
          <div className="text-[10px] text-muted-foreground">{lead.leadNumber}</div>
        </div>
        <TemperatureBadge temperature={lead.temperature} size="sm" />
      </div>

      {lead.destination && (
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <MapPin className="h-3 w-3 shrink-0" /> {lead.destination}
        </div>
      )}
      {lead.email && (
        <div className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
          <Mail className="h-3 w-3 shrink-0" /> {lead.email}
        </div>
      )}
      {lead.phone && (
        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Phone className="h-3 w-3 shrink-0" /> {lead.phone}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border/70 pt-2">
        <span className="text-[10px] text-muted-foreground">
          {lead.nextFollowUpDate ? `Follow-up ${formatDateForDisplay(lead.nextFollowUpDate)}` : 'No follow-up'}
        </span>
        {owner ? (
          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[9px] font-bold text-primary">
            {owner.firstName[0]}
            {owner.lastName?.[0]}
          </div>
        ) : (
          <span className="text-[10px] text-muted-foreground/70">Unassigned</span>
        )}
      </div>
    </div>
  );
}

export function LeadKanban({
  leads,
  users,
  onOpenLead,
  onChangeStage,
}: {
  leads: Lead[];
  users: AppUser[];
  onOpenLead: (lead: Lead) => void;
  onChangeStage: (lead: Lead, status: LeadStatus) => void;
}) {
  const [dragLeadId, setDragLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStatus | null>(null);

  const grouped = LEAD_PIPELINE_STAGES.reduce<Record<string, Lead[]>>((acc, stage) => {
    acc[stage] = leads.filter((l) => l.status === stage);
    return acc;
  }, {});

  return (
    <div className="flex gap-3 overflow-x-auto pb-4">
      {LEAD_PIPELINE_STAGES.map((stage) => {
        const meta = LEAD_STATUS_META[stage];
        const stageLeads = grouped[stage] ?? [];
        return (
          <div
            key={stage}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverStage(stage);
            }}
            onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverStage(null);
              const leadId = e.dataTransfer.getData('text/lead-id') || dragLeadId;
              const lead = leads.find((l) => l.id === leadId);
              if (lead && lead.status !== stage) onChangeStage(lead, stage);
              setDragLeadId(null);
            }}
            className={cn(
              'flex w-72 shrink-0 flex-col rounded-xl border border-border bg-muted/20 transition-colors',
              dragOverStage === stage && 'border-primary bg-primary/5',
            )}
          >
            <div className={cn('flex items-center justify-between rounded-t-xl border-b border-border px-3 py-2.5', meta.bg)}>
              <span className={cn('text-xs font-semibold', meta.text)}>{meta.label}</span>
              <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px] font-bold text-foreground">
                {stageLeads.length}
              </span>
            </div>
            <div className="flex-1 space-y-2 p-2.5" style={{ minHeight: 120 }}>
              {stageLeads.map((lead) => (
                <LeadCard
                  key={lead.id}
                  lead={lead}
                  users={users}
                  onOpen={() => onOpenLead(lead)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/lead-id', lead.id);
                    setDragLeadId(lead.id);
                  }}
                />
              ))}
              {stageLeads.length === 0 && (
                <div className="rounded-lg border border-dashed border-border/70 p-4 text-center text-[11px] text-muted-foreground">
                  No leads
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}