"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, X, ChevronRight, CreditCard, Users, Building2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { cn } from "@/lib/utils";
import {
  useInventoryAgents,
  useDeleteInventoryAgent,
  type InventoryAgent,
} from "@/lib/api/inventory";
import { TabPage, EmptyState } from "./UIPrimitives";

interface AgentsTabProps {
  onAdd: () => void;
  onEdit: (agent: InventoryAgent) => void;
}

export function AgentsTab({ onAdd, onEdit }: AgentsTabProps) {
  const router = useRouter();
  const { data: agents = [], isLoading } = useInventoryAgents();
  const remove = useDeleteInventoryAgent();

  return (
    <TabPage
      title="Agents"
      description="Define travel agents with their billing details, credit facilities, and assigned sales persons."
      action={
        <Can permissions={["inventory.lookups.agents.manage", "settings.manage"]}>
          <Button
            size="sm"
            onClick={onAdd}
            className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg shrink-0"
          >
            Add Agent
          </Button>
        </Can>
      }
    >
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
        </div>
      ) : agents.length === 0 ? (
        <EmptyState
          icon={Building2}
          message="No agents defined yet"
          hint='Click "Add Agent" to create your first agent profile.'
        />
      ) : (
        <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
          {agents.map((agent) => {
            const sp = agent.salesPerson;
            return (
              <div
                key={agent.id}
                className="bg-white px-4 py-3.5 flex items-center gap-4 group hover:bg-slate-50 transition-colors"
              >
                {/* Avatar */}
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-base shrink-0 overflow-hidden">
                  {agent.logoUrl ? (
                    <img src={agent.logoUrl} alt={agent.name} className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-xs font-bold text-slate-500">
                      {agent.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>

                {/* Main info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-800 truncate">{agent.name}</p>
                    {agent.invoicingCompany && (
                      <span className="text-xs text-slate-400 truncate hidden sm:block">
                        · {agent.invoicingCompany}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                    {agent.emailId && (
                      <span className="text-xs text-slate-400 truncate">{agent.emailId}</span>
                    )}
                    {sp && (
                      <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Users className="w-3 h-3" /> {sp.name}
                      </span>
                    )}
                  </div>
                </div>

                {/* Badges */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">
                    {agent.invoicingCurrency}
                  </span>
                  {agent.markupPct > 0 && (
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-100 px-2.5 py-1 rounded-lg">
                      +{agent.markupPct}%
                    </span>
                  )}
                  {agent.creditFacility && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2.5 py-1 rounded-lg flex items-center gap-1">
                      <CreditCard className="w-3 h-3" /> Credit
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <button
                    onClick={() => router.push(`/vendors/agents/${agent.id}`)}
                    className="flex items-center gap-1 px-2.5 h-7 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                  >
                    View 360 <ExternalLink className="w-3 h-3" />
                  </button>
                  <Can permissions={["inventory.lookups.agents.manage", "settings.manage"]}>
                    <button
                      onClick={() => onEdit(agent)}
                      className="flex items-center gap-1 px-2.5 h-7 rounded-lg text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                    >
                      Edit <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() =>
                        remove
                          .mutateAsync(agent.id)
                          .then(() => toast.success("Deleted"))
                          .catch(() => toast.error("Failed"))
                      }
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-400 hover:bg-red-50 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </Can>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </TabPage>
  );
}