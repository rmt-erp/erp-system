export function fmtUSD(nprAmount: number, usdRate: number | null): string | null {
  if (!nprAmount || !usdRate || usdRate <= 0) return null;
  const usd = nprAmount / usdRate;
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}