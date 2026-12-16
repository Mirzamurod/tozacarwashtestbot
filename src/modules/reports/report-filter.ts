import { addDays, diffDays, formatDateKey, formatPeriod, Period } from '../../common/date.util';

/** 📋 Hisobotlar filtri (admin tanlovi foydalanuvchi hujjatida saqlanadi) */
export type FilterPreset = 'today' | '7' | '30' | 'all' | 'range';

export interface ReportFilterState {
  preset: FilterPreset;
  /** faqat preset='range' bo'lganda */
  from?: string | null;
  to?: string | null;
  vehicleId?: string | null;
  employeeId?: string | null;
  page: number;
}

export const DEFAULT_REPORT_FILTER: ReportFilterState = {
  preset: '7',
  from: null,
  to: null,
  vehicleId: null,
  employeeId: null,
  page: 0,
};

export const DAYS_PER_PAGE = 20;

export const PRESETS: readonly FilterPreset[] = ['today', '7', '30', 'all', 'range'];

/** Filtr davri. earliest — eng birinchi hisobot sanasi ('all' uchun) */
export function filterPeriod(f: ReportFilterState, today: string, earliest: string | null): Period {
  switch (f.preset) {
    case 'today':
      return { from: today, to: today };
    case '30':
      return { from: addDays(today, -29), to: today };
    case 'all':
      return { from: earliest && earliest < today ? earliest : today, to: today };
    case 'range':
      if (f.from && f.to) return { from: f.from, to: f.to };
      return { from: addDays(today, -6), to: today };
    case '7':
    default:
      return { from: addDays(today, -6), to: today };
  }
}

/** "Bugun · 16.12.2026", "Oxirgi 7 kun · 10.12 – 16.12.2026" */
export function describePeriod(f: ReportFilterState, p: Period): string {
  const days = diffDays(p.from, p.to) + 1;
  switch (f.preset) {
    case 'today':
      return `Bugun · ${formatDateKey(p.from)}`;
    case '7':
      return `Oxirgi 7 kun · ${formatPeriod(p)}`;
    case '30':
      return `Oxirgi 30 kun · ${formatPeriod(p)}`;
    case 'all':
      return `Hammasi · ${formatPeriod(p)}`;
    default:
      return `${formatPeriod(p)} (${days} kun)`;
  }
}

/** Saqlangan qiymatni tekshirib, to'liq holatga keltiradi */
export function normalizeFilter(
  raw: Partial<ReportFilterState> | null | undefined,
): ReportFilterState {
  const f = { ...DEFAULT_REPORT_FILTER, ...(raw ?? {}) };
  if (!PRESETS.includes(f.preset)) f.preset = '7';
  if (f.preset === 'range' && !(f.from && f.to)) f.preset = '7';
  if (!Number.isInteger(f.page) || f.page < 0) f.page = 0;
  return f;
}
