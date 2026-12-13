"use client";

import React from "react";
import type { ExtraSaleAmendmentSection } from "@/lib/api/extraSaleAmendmentsApi";

/**
 * The before → after list of an extra-sale amendment, one block per area (Details, Service date, Services & itinerary, Pax,
 * Price, Payment & commission). Used by the Super Admin's amendment page and by the Extra Sales Logs.
 */
export function AmendmentChangesView({ sections }: { sections: ExtraSaleAmendmentSection[] | null | undefined }) {
  const list = (sections ?? []).filter((s) => s.groups.some((g) => g.changes.length > 0));
  if (list.length === 0) return <p className="text-sm text-slate-500">No changes recorded.</p>;
  return (
    <div className="space-y-3">
      {list.map((s, i) => (
        <section key={`${s.title}-${i}`} className="overflow-hidden rounded-lg border border-slate-200">
          <h3 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-600">{s.title}</h3>
          <ul className="divide-y divide-slate-100">
            {s.groups.flatMap((g) => g.changes).map((c, j) => (
              <li key={`${c.label}-${j}`} className="grid gap-1 px-4 py-2.5 text-sm md:grid-cols-[11rem_1fr_1fr] md:gap-3">
                <span className="text-xs font-semibold text-slate-500">{c.label}</span>
                <span className="break-words rounded bg-rose-50 px-2 py-0.5 text-rose-800 line-through decoration-rose-300">
                  {c.before ?? <span className="no-underline text-rose-300">empty</span>}
                </span>
                <span className="break-words rounded bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  {c.after ?? <span className="text-emerald-300">empty</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}