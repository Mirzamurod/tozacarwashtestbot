import dayjs, { Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

export const APP_TZ = 'Asia/Tashkent';

/** Hozirgi vaqt Toshkent bo'yicha */
export function now(): Dayjs {
  return dayjs().tz(APP_TZ);
}

/** Sana kaliti 'YYYY-MM-DD' (Toshkent vaqti bilan) */
export function toDateKey(d: Dayjs | Date = now()): string {
  return dayjs(d).tz(APP_TZ).format('YYYY-MM-DD');
}

export function todayKey(): string {
  return toDateKey(now());
}

/** 'YYYY-MM-DD' → '14.12.2026' */
export function formatDateKey(key: string): string {
  const [y, m, d] = key.split('-');
  return `${d}.${m}.${y}`;
}

export function formatDateTime(d: Date): string {
  return dayjs(d).tz(APP_TZ).format('DD.MM.YYYY HH:mm');
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateKey(key: string): boolean {
  const m = DATE_KEY_RE.exec(key);
  if (!m) return false;
  return dayjs.utc(key).format('YYYY-MM-DD') === key;
}

/** '2026-12-14' + 3 → '2026-12-17' */
export function addDays(key: string, days: number): string {
  return dayjs.utc(key).add(days, 'day').format('YYYY-MM-DD');
}

/** Ikki sana orasidagi kunlar (b − a) */
export function diffDays(a: string, b: string): number {
  return dayjs.utc(b).diff(dayjs.utc(a), 'day');
}

/** '15.12' | '15.12.2026' | '15/12/26' | '2026-12-15' → '2026-12-15' (noto'g'ri bo'lsa null) */
export function parseDateInput(input: string, today: string = todayKey()): string | null {
  const s = input.trim();
  if (DATE_KEY_RE.test(s)) return isValidDateKey(s) ? s : null;

  const m = /^(\d{1,2})[./\-\s](\d{1,2})(?:[./\-\s](\d{2}|\d{4}))?$/.exec(s);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (year < 100) year += 2000;
  const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateKey(key) ? key : null;
}

/** '2026-12-15' → '15.12' (qisqa ko'rinish) */
export function formatDateShort(key: string): string {
  const [, m, d] = key.split('-');
  return `${d}.${m}`;
}

export interface Period {
  /** 'YYYY-MM-DD' (kiradi) */
  from: string;
  /** 'YYYY-MM-DD' (kiradi) */
  to: string;
}

export type PeriodKey = 'today' | 'yesterday' | 'week' | 'lastweek' | 'month' | 'lastmonth';

/** Tayyor davrlar (hafta dushanbadan boshlanadi) */
export function periodOf(key: PeriodKey, today: string = todayKey()): Period {
  const d = dayjs.utc(today);
  const monday = d.subtract((d.day() + 6) % 7, 'day');
  const fmt = (x: Dayjs) => x.format('YYYY-MM-DD');
  switch (key) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'week':
      return { from: fmt(monday), to: today };
    case 'lastweek':
      return { from: fmt(monday.subtract(7, 'day')), to: fmt(monday.subtract(1, 'day')) };
    case 'month':
      return { from: fmt(d.startOf('month')), to: today };
    case 'lastmonth': {
      const prev = d.subtract(1, 'month');
      return { from: fmt(prev.startOf('month')), to: fmt(prev.endOf('month')) };
    }
  }
}

export function formatPeriod(p: Period): string {
  if (p.from === p.to) return formatDateKey(p.from);
  const sameYear = p.from.slice(0, 4) === p.to.slice(0, 4);
  return `${sameYear ? formatDateShort(p.from) : formatDateKey(p.from)} – ${formatDateKey(p.to)}`;
}

/** 'HH:mm' (Toshkent) dan beri o'tgan daqiqalar */
export function minutesOfDay(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** "19", "19:00", "19.00", "1900", "9:5" → "19:00" / "09:05"; noto'g'ri bo'lsa null */
export function parseTimeInput(input: string): string | null {
  const s = input.trim();
  const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?$/.exec(s) ?? /^(\d{1,2})[:.](\d{1,2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] !== undefined ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}
