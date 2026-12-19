export interface PayRuleLike {
  maxPrice: number | null;
  share: number;
}

/**
 * Moyka narxi bo'yicha ekipaj ulushi.
 * Qoidalar maxPrice o'sishi bo'yicha tekshiriladi, null — "qolgan hammasi".
 * Misol: [{200000→80000}, {null→90000}]: 180 000 → 80 000, 200 000 → 80 000, 250 000 → 90 000
 */
export function computeShare(washPrice: number, rules: PayRuleLike[]): number {
  const sorted = [...rules].sort((a, b) => (a.maxPrice ?? Infinity) - (b.maxPrice ?? Infinity));
  const rule = sorted.find((r) => r.maxPrice === null || washPrice <= r.maxPrice);
  return rule ? rule.share : 0;
}

/**
 * Summani teng bo'ladi (butun so'm). Qoldiq ro'yxatdagi birinchi kishiga.
 * 80 000 / 3 → [26 668, 26 666, 26 666]
 */
export function splitEqual<T>(amount: number, people: T[]): Array<{ who: T; amount: number }> {
  if (!people.length) return [];
  const base = Math.floor(amount / people.length);
  const remainder = amount - base * people.length;
  return people.map((who, i) => ({ who, amount: base + (i === 0 ? remainder : 0) }));
}

/**
 * Bo'shliq bilan yozilgan minglik guruhlarni birlashtiradi:
 *   ["300", "000", "85", "000"] → ["300 000", "85 000"]
 */
export function mergeThousandGroups(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    const last = out[out.length - 1];
    if (last !== undefined && /^\d{3}$/.test(t) && /^\d{1,3}( \d{3})*$/.test(last)) {
      out[out.length - 1] = `${last} ${t}`;
    } else {
      out.push(t);
    }
  }
  return out;
}

/**
 * Admin yozgan qoidalar matni:
 *   200000 80000
 *   300 000 gacha 85 000
 *   * 90000
 * Xato bo'lsa — tushunilmagan qator.
 */
export function parsePayRulesText(
  text: string,
  parse: (s: string) => number | null,
): { rules: PayRuleLike[] } | { badLine: string } {
  const rules: PayRuleLike[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tokens = line
      .split(/\s+/)
      .filter((t) => !/^(gacha|→|->|-|=|:)$/i.test(t));
    const open = tokens[0] === '*' || /^qolgan/i.test(tokens[0]);
    const numbers = mergeThousandGroups(open ? tokens.slice(1) : tokens);
    if (numbers.length !== (open ? 1 : 2)) return { badLine: line };
    const maxPrice = open ? null : parse(numbers[0]);
    const share = parse(numbers[numbers.length - 1]);
    if ((!open && maxPrice === null) || share === null) return { badLine: line };
    rules.push({ maxPrice, share });
  }
  return { rules };
}

/** Chegaralilar o'sish tartibida, "qolgan hammasi" (null) oxirida */
export function sortRules<T extends PayRuleLike>(rules: T[]): T[] {
  return [...rules].sort((a, b) => (a.maxPrice ?? Infinity) - (b.maxPrice ?? Infinity));
}
