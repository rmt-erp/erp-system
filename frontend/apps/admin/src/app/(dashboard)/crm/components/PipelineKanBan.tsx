'use client';

// Unified Lead → Quotation → Booking pipeline/kanban (CRM funnel Phase 2,
// item 3). Reuses the exact drag/column interaction pattern from
// leads/components/LeadKanBan.tsx — a column per stage, draggable cards,
// drop-to-advance — rather than inventing a new board component from
// scratch. It can't reuse LeadKanban itself (that component is typed to
// Lead-only cards), so this is a new component modeled on it, covering the
// three stage families the existing Lead-only board doesn't span:
//   Lead stages (pre-quotation)  →  Quotation stages  →  Won (booked)
// A lead that already has a quotation is shown only in its quotation
// column, never duplicated in both — see quotedLeadIds below.
import { useState } from 'react';
import Link from 'next/link';
import { Mail, Phone, MapPin, FileText, Briefcase } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Lead, leadFullName } from '../../../types/lead';
import { Quotation, QUOTATION_STATUS_META, QUOTATION_PIPELINE, QuotationStatus } from '../../../types/quotation';
import type { Booking } from '@/lib/api/bookingApi';
import { TemperatureBadge } from '../leads/components/Badges';
import type { AppUser } from '@/lib/api/leadsApi';

// ── Stage model ──────────────────────────────────────────────────────────
// Pre-quotation lead stages, in funnel order (mirrors the first five of
// LEAD_PIPELINE_STAGES — WON/LOST/DORMANT are terminal lead outcomes, not
// part of this deal-value funnel).
const LEAD_FUNNEL_STAGES: { status: Lead['status']; label: string; bg: string; text: string; border: string }[] = [
  { status: 'new' as Lead['status'], label: 'New', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-200' },
  { status: 'contacted' as Lead['status'], label: 'Contacted', bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
  { status: 'qualified' as Lead['status'], label: 'Qualified', bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200' },
  { status: 'proposal_sent' as Lead['status'], label: 'Proposal Sent', bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200' },
  { status: 'negotiation' as Lead['status'], label: 'Negotiation', bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
];

type PipelineCard =
  | { kind: 'lead'; id: string; lead: Lead }
  | { kind: 'quotation'; id: string; quotation: Quotation }
  | { kind: 'won'; id: string; quotation: Quotation; booking: Booking | null };

type StageKind = 'lead' | 'quotation' | 'won';

interface Stage {
  key: string;
  kind: StageKind;
  label: string;
  bg: string;
  text: string;
  border: string;
  leadStatus?: Lead['status'];
  quotationStatus?: QuotationStatus;
}

function buildStages(): Stage[] {
  const leadStages: Stage[] = LEAD_FUNNEL_STAGES.map((s) => ({
    key: `lead-${s.status}`,
    kind: 'lead',
    label: s.label,
    bg: s.bg,
    text: s.text,
    border: s.border,
    leadStatus: s.status,
  }));

  // QUOTATION_PIPELINE is [DRAFT, SENT, VIEWED, ACCEPTED, CONVERTED] — every
  // stage but CONVERTED becomes its own quotation-kind column here;
  // CONVERTED becomes the "Won" column, valued off the real booking.
  const quotationStages: Stage[] = QUOTATION_PIPELINE.filter((s) => s !== QuotationStatus.CONVERTED).map((s) => {
    const meta = QUOTATION_STATUS_META[s];
    return { key: `quote-${s}`, kind: 'quotation', label: meta.label, bg: meta.bg, text: meta.text, border: meta.border, quotationStatus: s };
  });

  const wonStage: Stage = {
    key: 'won',
    kind: 'won',
    label: 'Won (Booked)',
    ...{ bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  };

  return [...leadStages, ...quotationStages, wonStage];
}

const STAGES = buildStages();

function money(amount: number, currency: string) {
  return Number(amount || 0).toLocaleString(undefined, { style: 'currency', currency: currency || 'USD' });
}

// ── Cards ────────────────────────────────────────────────────────────────

function LeadPipelineCard({ lead, users, onDragStart }: { lead: Lead; users: AppUser[]; onDragStart: (e: React.DragEvent) => void }) {
  const owner = users.find((u) => u.id === lead.assignedTo);
  return (
    <Link
      href={`/crm/leads?openLead=${lead.id}`}
      draggable
      onDragStart={onDragStart}
      className="block cursor-grab space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing"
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
        <span className="text-[10px] font-semibold text-foreground">
          {lead.budgetMax || lead.budgetMin ? money(lead.budgetMax ?? lead.budgetMin ?? 0, lead.currency) : 'No budget set'}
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
    </Link>
  );
}

function QuotationPipelineCard({ quotation, onDragStart }: { quotation: Quotation; onDragStart: (e: React.DragEvent) => void }) {
  const partyName = quotation.customerName || quotation.leadName || 'Unlinked';
  return (
    <Link
      href={`/crm/quotations/${quotation.id}`}
      draggable
      onDragStart={onDragStart}
      className="block cursor-grab space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">{partyName}</div>
          <div className="text-[10px] text-muted-foreground">{quotation.quotationNumber}</div>
        </div>
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </div>
      <div className="flex items-center justify-between border-t border-border/70 pt-2">
        <span className="text-[11px] font-semibold text-foreground">{money(quotation.totalAmount, quotation.currency)}</span>
        <span className="text-[10px] text-muted-foreground">v{quotation.version}</span>
      </div>
    </Link>
  );
}

function WonPipelineCard({ quotation, booking }: { quotation: Quotation; booking: Booking | null }) {
  const amount = booking?.totalAmount ?? quotation.totalAmount;
  const currency = booking?.currency ?? quotation.currency;
  return (
    <Link
      href={booking ? `/bookings/${booking.id}` : `/crm/quotations/${quotation.id}`}
      className="block space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">{booking?.itineraryTitle || quotation.customerName || quotation.leadName || 'Unlinked'}</div>
          <div className="text-[10px] text-muted-foreground">{booking?.bookingNumber ?? quotation.quotationNumber}</div>
        </div>
        <Briefcase className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </div>
      <div className="flex items-center justify-between border-t border-border/70 pt-2">
        <span className="text-[11px] font-semibold text-emerald-700">{money(amount, currency)}</span>
        {booking && <span className="rounded-full border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground">{booking.status.replace(/_/g, ' ')}</span>}
      </div>
    </Link>
  );
}

// ── Board ────────────────────────────────────────────────────────────────

export function PipelineKanban({
  leads,
  quotations,
  bookingsById,
  users,
  onMoveLead,
  onMoveQuotation,
}: {
  leads: Lead[];
  quotations: Quotation[];
  bookingsById: Map<string, Booking>;
  users: AppUser[];
  onMoveLead: (lead: Lead, status: Lead['status']) => void;
  onMoveQuotation: (quotation: Quotation, status: QuotationStatus) => void;
}) {
  const [dragCard, setDragCard] = useState<PipelineCard | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  // A lead that already has a quotation is represented by that quotation's
  // card instead — never shown (and never double-counted) in a lead column.
  const quotedLeadIds = new Set(quotations.filter((q) => q.leadId).map((q) => q.leadId as string));

  const cardsByStage = new Map<string, PipelineCard[]>();
  for (const stage of STAGES) {
    if (stage.kind === 'lead') {
      cardsByStage.set(
        stage.key,
        leads
          .filter((l) => l.status === stage.leadStatus && !quotedLeadIds.has(l.id))
          .map((l) => ({ kind: 'lead' as const, id: l.id, lead: l })),
      );
    } else if (stage.kind === 'quotation') {
      cardsByStage.set(
        stage.key,
        quotations
          .filter((q) => q.status === stage.quotationStatus)
          .map((q) => ({ kind: 'quotation' as const, id: q.id, quotation: q })),
      );
    } else {
      cardsByStage.set(
        stage.key,
        quotations
          .filter((q) => q.status === QuotationStatus.CONVERTED)
          .map((q) => ({ kind: 'won' as const, id: q.id, quotation: q, booking: (q.convertedToBookingId && bookingsById.get(q.convertedToBookingId)) || null })),
      );
    }
  }

  const stageValue = (stage: Stage) => {
    const cards = cardsByStage.get(stage.key) ?? [];
    return cards.reduce((sum, c) => {
      if (c.kind === 'lead') return sum + (c.lead.budgetMax ?? c.lead.budgetMin ?? 0);
      if (c.kind === 'quotation') return sum + Number(c.quotation.totalAmount || 0);
      return sum + Number((c.booking?.totalAmount ?? c.quotation.totalAmount) || 0);
    }, 0);
  };

  const handleDrop = (stage: Stage) => {
    setDragOverStage(null);
    const card = dragCard;
    setDragCard(null);
    if (!card || card.kind !== stage.kind) return; // no cross-kind drops — see file header
    if (card.kind === 'lead' && stage.leadStatus && card.lead.status !== stage.leadStatus) {
      onMoveLead(card.lead, stage.leadStatus);
    } else if (card.kind === 'quotation' && stage.quotationStatus && card.quotation.status !== stage.quotationStatus) {
      onMoveQuotation(card.quotation, stage.quotationStatus);
    }
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-4">
      {STAGES.map((stage) => {
        const cards = cardsByStage.get(stage.key) ?? [];
        const total = stageValue(stage);
        return (
          <div
            key={stage.key}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverStage(stage.key);
            }}
            onDragLeave={() => setDragOverStage((s) => (s === stage.key ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              handleDrop(stage);
            }}
            className={cn(
              'flex w-72 shrink-0 flex-col rounded-xl border border-border bg-muted/20 transition-colors',
              dragOverStage === stage.key && (dragCard?.kind === stage.kind ? 'border-primary bg-primary/5' : 'border-destructive/50'),
            )}
          >
            <div className={cn('rounded-t-xl border-b border-border px-3 py-2.5', stage.bg)}>
              <div className="flex items-center justify-between">
                <span className={cn('text-xs font-semibold', stage.text)}>{stage.label}</span>
                <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px] font-bold text-foreground">{cards.length}</span>
              </div>
              <div className="mt-0.5 text-[10px] font-medium text-muted-foreground">{money(total, 'USD')}</div>
            </div>
            <div className="flex-1 space-y-2 p-2.5" style={{ minHeight: 120 }}>
              {cards.map((card) => {
                const onDragStart = (e: React.DragEvent) => {
                  e.dataTransfer.setData('text/pipeline-card', card.id);
                  setDragCard(card);
                };
                if (card.kind === 'lead') return <LeadPipelineCard key={card.id} lead={card.lead} users={users} onDragStart={onDragStart} />;
                if (card.kind === 'quotation') return <QuotationPipelineCard key={card.id} quotation={card.quotation} onDragStart={onDragStart} />;
                return <WonPipelineCard key={card.id} quotation={card.quotation} booking={card.booking} />;
              })}
              {cards.length === 0 && (
                <div className="rounded-lg border border-dashed border-border/70 p-4 text-center text-[11px] text-muted-foreground">Empty</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}