/** 1234000 → "1 234 000" */
export function formatMoney(amount: number): string {
  const sign = amount < 0 ? '−' : '';
  return sign + Math.abs(Math.trunc(amount)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** 1234000 → "1 234 000 so'm" */
export function formatSum(amount: number): string {
  return `${formatMoney(amount)} so'm`;
}

/**
 * Foydalanuvchi yozgan summani tushunadi:
 *   "180000", "180 000", "180.000", "180k", "1.5k", "180 ming", "180 000 so'm"
 * 1000 dan kichik son minglik deb olinadi: "180" → 180 000, "20" → 20 000.
 * Tushunmasa null.
 */
export function parseMoney(input: string): number | null {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/(so['ʻ’`]?m|sum|сум)$/u, '')
    .trim();
  if (!s) return null;

  const k = /^(.*?)\s*(k|к|ming|минг)$/u.exec(s);
  if (k) {
    s = k[1].replace(',', '.').replace(/\s/g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    return Math.round(Number(s) * 1000);
  }

  s = s.replace(/[\s.,]/g, '');
  if (!/^\d+$/.test(s)) return null;
  let n = Number(s);
  if (n > 0 && n < 1000) n *= 1000;
  return n;
}
