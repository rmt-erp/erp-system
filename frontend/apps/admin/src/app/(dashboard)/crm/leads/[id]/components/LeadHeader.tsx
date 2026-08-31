'use client';

import { ArrowLeft, Pencil, FileText, ArrowRightCircle, Mail, Phone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { Lead, leadFullName } from '../../../../../types/lead';
import { TemperatureBadge, StatusBadge, SourceBadge } from '../../components/Badges';

export function LeadHeader({
  lead,
  onEdit,
  onConvert,
  converting,
}: {
  lead: Lead;
  onEdit: () => void;
  onConvert: () => void;
  converting: boolean;
}) {
  const router = useRouter();
  const initials = `${lead.firstName?.[0] ?? ''}${lead.lastName?.[0] ?? ''}`.toUpperCase();
  const isConverted = !!lead.convertedToCustomerId;

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
      <button
        onClick={() => router.push('/crm/leads')}
        className="mb-4 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All leads
      </button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-xl font-bold text-primary">
            {initials || '?'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {leadFullName(lead)}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{lead.leadNumber}</p>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={lead.status} />
              <TemperatureBadge temperature={lead.temperature} />
              <SourceBadge source={lead.source} />
              {isConverted && (
                <Link
                  href={`/crm/customers/${lead.convertedToCustomerId}`}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
                >
                  Converted — view customer profile →
                </Link>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {lead.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3" /> {lead.email}
                </span>
              )}
              {lead.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" /> {lead.phone}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Can permission="crm.quotations.create">
            <Link href={`/crm/quotations/new?leadId=${lead.id}`}>
              <Button variant="outline" size="sm">
                <FileText className="mr-1.5 h-3.5 w-3.5" /> New quotation
              </Button>
            </Link>
          </Can>
          <Can permission="crm.leads.edit">
            <Button variant="outline" size="sm" onClick={onEdit}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
            </Button>
            <Button size="sm" onClick={onConvert} disabled={converting || isConverted}>
              <ArrowRightCircle className="mr-1.5 h-3.5 w-3.5" />
              {isConverted ? 'Already converted' : converting ? 'Converting…' : 'Convert'}
            </Button>
          </Can>
        </div>
      </div>
    </div>
  );
}