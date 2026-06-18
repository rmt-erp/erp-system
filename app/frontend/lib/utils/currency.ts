export function fmtUSD(
  nett: number,
  currency: string,
  usdRate: number | null
): { primary: string; secondary: string | null } {
  const primary = `${currency} ${nett.toLocaleString()}`;
  if (currency === 'NPR' && usdRate && usdRate > 0) {
    const usd = nett / usdRate;
    return {
      primary,
      secondary: `$ ${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    };
  }
  return { primary, secondary: null };
}