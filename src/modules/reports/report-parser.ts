import { PaymentType } from '../../common/enums';

/**
 * Hisobotdagi mashina (yozilishidan oldin).
 * Moyka puli bir necha to'lovdan iborat bo'lishi mumkin (masalan 150 000 naqd + 30 000 karta).
 * Chivi — alohida summa, doim xodim qo'lida (naqd).
 */
export interface ItemPayment {
  method: PaymentType;
  /** "Boshqa" turi uchun xodim yozgan nom */
  label: string | null;
  amount: number;
  /** Pul pulni olgan xodim qo'lidami (naqd) yoki firma hisobiga tushganmi */
  inHand: boolean;
}

export interface ParsedItem {
  carName: string;
  /** = payments yig'indisi */
  washPrice: number;
  tip: number;
  payments: ItemPayment[];
  /** Chivi xodim qo'lida. Yangi yozuvlarda doim true */
  tipInHand: boolean;
}

/**
 * Servisga beriladigan shakl: yangi (payments bilan) yoki eski/qisqa (bitta to'lov turi).
 * Eski shaklda chivi to'lov turi bilan birga ketadi (karta bo'lsa — firma hisobiga).
 */
export type ItemInput =
  | { carName: string; tip: number; payments: ItemPayment[]; tipInHand?: boolean }
  | { carName: string; tip: number; washPrice: number; paymentType: PaymentType };

export const LIMITS = {
  carNameMax: 40,
  priceMin: 1_000,
  priceMax: 10_000_000,
  tipMax: 5_000_000,
  labelMax: 30,
  paymentsMax: 10,
} as const;

/** Qaysi to'lov turlari xodim qo'lida qoladi (Boshqa — xodim o'zi aytadi) */
export function inHandByDefault(method: PaymentType): boolean {
  return method === PaymentType.Cash;
}

export function normalizeItem(input: ItemInput): ParsedItem {
  if ('payments' in input) {
    return {
      carName: input.carName.trim(),
      washPrice: input.payments.reduce((s, p) => s + p.amount, 0),
      tip: input.tip,
      payments: input.payments.map((p) => ({ ...p, label: p.label?.trim() || null })),
      tipInHand: input.tipInHand ?? true,
    };
  }
  const inHand = inHandByDefault(input.paymentType);
  return {
    carName: input.carName.trim(),
    washPrice: input.washPrice,
    tip: input.tip,
    payments: [{ method: input.paymentType, label: null, amount: input.washPrice, inHand }],
    tipInHand: inHand,
  };
}

/** Moyka pulining xodim qo'lidagi qismi */
export function cashOf(payments: ItemPayment[]): number {
  return payments.filter((p) => p.inHand).reduce((s, p) => s + p.amount, 0);
}

/** Saqlanadigan "asosiy" to'lov turi (faqat ma'lumot uchun) */
export function mainMethod(payments: ItemPayment[]): PaymentType {
  return payments[0]?.method ?? PaymentType.Cash;
}

export const PAYMENT_LABEL: Record<PaymentType, string> = {
  [PaymentType.Cash]: 'naqd',
  [PaymentType.Card]: 'karta',
  [PaymentType.Click]: 'Click',
  [PaymentType.Payme]: 'Payme',
  [PaymentType.Other]: 'boshqa',
  [PaymentType.ClickPayme]: 'Click/Payme',
};

export const PAYMENT_ICON: Record<PaymentType, string> = {
  [PaymentType.Cash]: '💵',
  [PaymentType.Card]: '💳',
  [PaymentType.Click]: '📱',
  [PaymentType.Payme]: '📱',
  [PaymentType.Other]: '✍️',
  [PaymentType.ClickPayme]: '📱',
};

/** "naqd", "Click", "Uzum (qo'lda)" */
export function paymentName(p: Pick<ItemPayment, 'method' | 'label' | 'inHand'>): string {
  if (p.method === PaymentType.Other) {
    return `${p.label || PAYMENT_LABEL[p.method]} (${p.inHand ? "qo'lda" : 'firmaga'})`;
  }
  return PAYMENT_LABEL[p.method];
}

/** Bir qatorda: "naqd 150 000 + karta 30 000" (bitta bo'lsa faqat turi) */
export function paymentsSummary(payments: ItemPayment[], fmt: (n: number) => string): string {
  if (payments.length === 1) return paymentName(payments[0]);
  return payments.map((p) => `${paymentName(p)} ${fmt(p.amount)}`).join(' + ');
}

export function validateItem(item: ParsedItem): string | null {
  if (!item.carName) return "Mashina nomi yo'q.";
  if (item.carName.length > LIMITS.carNameMax) return `Mashina nomi juda uzun (ko'pi bilan ${LIMITS.carNameMax}).`;
  if (!item.payments.length) return "Moyka summasi kiritilmagan.";
  if (item.payments.length > LIMITS.paymentsMax) return `Ko'pi bilan ${LIMITS.paymentsMax} ta to'lov.`;
  for (const p of item.payments) {
    if (!Number.isInteger(p.amount) || p.amount <= 0) return "To'lov summasi noto'g'ri.";
    if (!Object.values(PaymentType).includes(p.method)) return "To'lov turi noto'g'ri.";
    if (p.method === PaymentType.Other && (!p.label || p.label.length > LIMITS.labelMax)) {
      return "\"Boshqa\" to'lov turining nomi noto'g'ri.";
    }
  }
  const sum = item.payments.reduce((s, p) => s + p.amount, 0);
  if (sum !== item.washPrice) return "To'lovlar yig'indisi narxga teng emas.";
  if (item.washPrice < LIMITS.priceMin || item.washPrice > LIMITS.priceMax) {
    return "Moyka summasi 1 000 dan 10 000 000 gacha bo'lishi kerak.";
  }
  if (!Number.isInteger(item.tip) || item.tip < 0 || item.tip > LIMITS.tipMax) return "Chivi noto'g'ri.";
  return null;
}
