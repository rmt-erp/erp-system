/**
 * Money helpers for the ledger.
 *
 * Amounts are stored as NUMERIC(18,2) and surface in JS as numbers. Adding
 * floats directly (0.1 + 0.2) would make perfectly balanced entries look
 * unbalanced, so every comparison / sum in the finance module goes through
 * integer minor units ("cents") instead.
 */

/** Round a number to 2 decimals using integer arithmetic (half away from zero). */
export function round2(value: number | string | null | undefined): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  const sign = n < 0 ? -1 : 1;
  // toFixed(8) first strips binary noise like 1.005 → 1.00499999…
  return (sign * Math.round(Math.abs(Number(n.toFixed(8))) * 100 + 1e-9)) / 100;
}

/** Number → integer minor units. */
export function toCents(value: number | string | null | undefined): number {
  return Math.round(round2(value) * 100);
}

/** Integer minor units → number with 2 decimals. */
export function fromCents(cents: number): number {
  return cents / 100;
}

/** Sum a list of amounts without floating-point drift. */
export function sumMoney(values: Array<number | string | null | undefined>): number {
  return fromCents(values.reduce<number>((acc, v) => acc + toCents(v), 0));
}

/** Exchange rates keep 6 decimals. */
export function round6(value: number | string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : 0;
}

/** TypeORM column transformer: NUMERIC (string from pg) ⇄ number. */
export const numericTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | number | null | undefined) =>
    value === null || value === undefined ? (value as any) : Number(value),
};