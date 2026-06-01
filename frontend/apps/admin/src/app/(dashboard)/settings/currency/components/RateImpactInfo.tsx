"use client";

/**
 * RateImpactInfo — static explainer cards, no props needed.
 */

const CARDS = [
  {
    title: "Before Override Date",
    body: "All invoices, budgets, and receipts keep the original rate. No recalculation or retroactive changes.",
    className: "border-border/70 bg-muted/30",
  },
  {
    title: "At Override Point",
    body: "Audit log records old rate, new rate, date/time, user, and written reason. Permanent history.",
    className: "border-amber-500/30 bg-amber-500/10",
  },
  {
    title: "After Override Date",
    body: "New bookings, budgets, and invoices automatically use the updated rate.",
    className: "border-emerald-500/30 bg-emerald-500/10",
  },
];

export function RateImpactInfo() {
  return (
    <section className="px-4 py-3 surface-panel">
      <p className="mb-3 text-sm font-semibold text-foreground">
        How Rate Changes Impact Transactions
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {CARDS.map(({ title, body, className }) => (
          <div key={title} className={`p-3 border rounded-lg ${className}`}>
            <p className="text-sm font-medium text-foreground">{title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
