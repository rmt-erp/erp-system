'use client';

// services/components/ServiceAgentPricingSection.tsx
// Self-fetching agent multi-select for the service add/edit wizard (Step 2).
// Fetches agents directly via useInventoryAgents hook — no prop needed.

import React, { useState } from 'react';
import { Users, Plus, Trash2, Search, Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useInventoryAgents } from '@/lib/api/inventory';
import type { ServiceAgentPricingRecord } from '@/lib/api/serviceApi';

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

interface Props {
  data:     ServiceAgentPricingRecord[];
  onChange: (next: ServiceAgentPricingRecord[]) => void;
  // inventoryAgents prop kept for backwards compat but ignored — we self-fetch
  inventoryAgents?: any[];
}

export function ServiceAgentPricingSection({ data, onChange }: Props) {
  const { data: rawAgents, isLoading } = useInventoryAgents();

  // Normalise InventoryAgent → simple shape we need
  const allAgents = (rawAgents ?? [])
    .filter((a: any) => a.isActive !== false)
    .map((a: any) => ({
      id:        a.id as string,
      name:      a.name as string,
      currency:  (a.invoicingCurrency || a.currency || 'USD') as string,
      markupPct: Number(a.markupPct ?? 0),
    }));

  const [search,         setSearch]         = useState('');
  const [showManual,     setShowManual]      = useState(false);
  const [manualName,     setManualName]      = useState('');
  const [manualCurrency, setManualCurrency]  = useState('USD');
  const [manualMarkup,   setManualMarkup]    = useState<number>(0);

  const filtered = allAgents.filter(a =>
    a.name.toLowerCase().includes(search.toLowerCase())
  );

  // Set of inv-{id} already in data
  const selectedInvIds = new Set(
    data.filter(d => d.id.startsWith('inv-')).map(d => d.id.replace('inv-', ''))
  );

  const toggle = (agent: { id: string; name: string; currency: string; markupPct: number }) => {
    if (selectedInvIds.has(agent.id)) {
      onChange(data.filter(d => d.id !== `inv-${agent.id}`));
    } else {
      onChange([...data, {
        id:       `inv-${agent.id}`,
        agent:    agent.name,
        currency: agent.currency,
        markup:   agent.markupPct,
      }]);
    }
  };

  const addManual = () => {
    if (!manualName.trim()) return;
    onChange([...data, {
      id:       uid(),
      agent:    manualName.trim(),
      currency: manualCurrency,
      markup:   manualMarkup,
    }]);
    setManualName(''); setManualCurrency('USD'); setManualMarkup(0);
    setShowManual(false);
  };

  const updateRow = (id: string, patch: Partial<ServiceAgentPricingRecord>) =>
    onChange(data.map(a => a.id === id ? { ...a, ...patch } : a));

  const removeRow = (id: string) =>
    onChange(data.filter(a => a.id !== id));

  return (
    <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 bg-stone-50">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-violet-500" />
          <span className="text-sm font-semibold text-stone-800">Agent pricing</span>
          <span className="text-[10px] text-stone-400 font-normal">(optional)</span>
        </div>
        {data.length > 0 && (
          <span className="text-[10px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-2 py-0.5 rounded-full">
            {data.length} agent{data.length !== 1 ? 's' : ''} selected
          </span>
        )}
      </div>

      <div className="p-4 space-y-4">
        <p className="text-xs text-stone-500">
          Select agents to set agent-specific selling prices.{' '}
          Formula: <span className="font-mono font-semibold text-stone-700">Selling = Nett × (1 + Markup%)</span>
        </p>

        {/* ── Inventory checklist ── */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
            Select from inventory
          </p>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search agents…"
              className="w-full pl-8 pr-3 py-2 text-xs border border-stone-200 rounded-lg bg-stone-50 focus:outline-none focus:ring-2 focus:ring-violet-300 focus:border-violet-400"
            />
          </div>

          <div className="border border-stone-200 rounded-lg overflow-hidden max-h-52 overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-stone-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading agents…
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                {search ? 'No agents match your search.' : 'No active agents in inventory.'}
              </p>
            ) : (
              filtered.map(agent => {
                const selected = selectedInvIds.has(agent.id);
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => toggle(agent)}
                    className={cn(
                      'w-full flex items-center gap-3 px-3 py-2.5 text-left text-xs transition-colors border-b border-stone-100 last:border-0',
                      selected ? 'bg-violet-50 hover:bg-violet-100' : 'bg-white hover:bg-stone-50',
                    )}
                  >
                    {/* Checkbox */}
                    <div className={cn(
                      'w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors',
                      selected ? 'bg-violet-600 border-violet-600' : 'bg-white border-stone-300',
                    )}>
                      {selected && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                    </div>
                    <span className={cn('flex-1 font-medium', selected ? 'text-violet-800' : 'text-stone-700')}>
                      {agent.name}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-stone-400 text-[10px]">{agent.currency}</span>
                      <span className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded border',
                        selected
                          ? 'bg-violet-100 text-violet-700 border-violet-200'
                          : 'bg-stone-100 text-stone-500 border-stone-200',
                      )}>
                        {agent.markupPct}%
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* ── Selected agents editable table ── */}
        {data.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
              Selected — adjust markup if needed
            </p>
            <div className="border border-stone-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th className="text-left px-3 py-2 text-[10px] font-semibold text-stone-500 uppercase tracking-wide">Agent</th>
                    <th className="text-left px-3 py-2 text-[10px] font-semibold text-stone-500 uppercase tracking-wide">Currency</th>
                    <th className="text-right px-3 py-2 text-[10px] font-semibold text-stone-500 uppercase tracking-wide">Markup %</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.map(ap => (
                    <tr key={ap.id} className="group bg-white hover:bg-stone-50/50">
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={ap.agent}
                          onChange={e => updateRow(ap.id, { agent: e.target.value })}
                          className="w-full bg-transparent border-0 outline-none text-stone-800 font-medium focus:bg-violet-50 focus:ring-1 focus:ring-violet-300 rounded px-1 py-0.5"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={ap.currency}
                          onChange={e => updateRow(ap.id, { currency: e.target.value.toUpperCase().slice(0, 3) })}
                          className="w-16 bg-transparent border-0 outline-none text-stone-600 font-mono focus:bg-violet-50 focus:ring-1 focus:ring-violet-300 rounded px-1 py-0.5"
                          maxLength={3}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={ap.markup}
                            onChange={e => updateRow(ap.id, { markup: Math.max(0, Number(e.target.value)) })}
                            className="w-16 text-right bg-transparent border-0 outline-none text-violet-700 font-semibold focus:bg-violet-50 focus:ring-1 focus:ring-violet-300 rounded px-1 py-0.5"
                          />
                          <span className="text-stone-400">%</span>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() => removeRow(ap.id)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-red-50 text-stone-300 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Manual add ── */}
        {showManual ? (
          <div className="border border-dashed border-violet-300 rounded-lg p-3 space-y-3 bg-violet-50/40">
            <p className="text-[11px] font-semibold text-violet-700">Add agent manually</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-[10px] text-stone-500 mb-1 font-medium">Agent name</label>
                <input
                  type="text"
                  value={manualName}
                  onChange={e => setManualName(e.target.value)}
                  placeholder="Agent name"
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
                />
              </div>
              <div>
                <label className="block text-[10px] text-stone-500 mb-1 font-medium">Currency</label>
                <input
                  type="text"
                  value={manualCurrency}
                  onChange={e => setManualCurrency(e.target.value.toUpperCase().slice(0, 3))}
                  maxLength={3}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-stone-500 mb-1 font-medium">Markup %</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={manualMarkup}
                  onChange={e => setManualMarkup(Math.max(0, Number(e.target.value)))}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-300"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addManual}
                disabled={!manualName.trim()}
                className="flex items-center gap-1 px-3 py-1.5 bg-violet-600 text-white text-xs font-medium rounded-lg hover:bg-violet-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="w-3 h-3" /> Add agent
              </button>
              <button
                type="button"
                onClick={() => { setShowManual(false); setManualName(''); }}
                className="px-3 py-1.5 text-xs text-stone-500 hover:text-stone-700 rounded-lg border border-stone-200 hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowManual(true)}
            className="flex items-center gap-1.5 text-xs text-stone-500 hover:text-violet-600 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add agent not in inventory
          </button>
        )}
      </div>
    </div>
  );
}