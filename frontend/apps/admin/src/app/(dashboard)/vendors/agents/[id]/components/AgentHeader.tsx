'use client';

import { ArrowLeft, Phone, Mail, Percent, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AgentDetail } from '@/lib/api/vendorApi';

export function AgentHeader({ agent }: { agent: AgentDetail }) {
  const router = useRouter();
  const initials = (agent.name ?? '?').slice(0, 2).toUpperCase();

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm">
      <button
        onClick={() => router.push('/settings/inventory-setup')}
        className="mb-4 flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All agents
      </button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-xl font-bold text-primary">
            {initials}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{agent.name}</h1>
              <span
                className={
                  agent.isActive
                    ? 'rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600'
                    : 'rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground'
                }
              >
                {agent.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            {agent.contactPerson && <p className="mt-0.5 text-xs text-muted-foreground">{agent.contactPerson}</p>}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {agent.emailId && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3" /> {agent.emailId}
                </span>
              )}
              {agent.contactNumber && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" /> {agent.contactNumber}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Percent className="h-3 w-3" /> {agent.markupPct}% markup
              </span>
              <span className="flex items-center gap-1">
                <Wallet className="h-3 w-3" /> {agent.invoicingCurrency ?? agent.currency}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}