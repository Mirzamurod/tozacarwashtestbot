/** Telefon raqamini +998XXXXXXXXX ko'rinishiga keltiradi; noto'g'ri bo'lsa null */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith('998')) return `+${digits}`;
  return null;
}

/** +998901234567 → +998 90 123 45 67 */
export function formatPhone(phone: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** Ism/nom: bo'shliqlarni tozalaydi, uzunlikni tekshiradi; xato bo'lsa xabar qaytaradi */
export function validateName(value: string, min = 2, max = 60): string | null {
  const v = value.trim();
  if (v.includes('\n')) return "Bir qatorda yozing.";
  if (v.length < min) return `Kamida ${min} ta belgi bo'lishi kerak.`;
  if (v.length > max) return `Ko'pi bilan ${max} ta belgi bo'lishi mumkin.`;
  return null;
}

export function cleanName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Davlat raqami: katta harflar, bitta bo'shliq */
export function normalizePlate(input: string): string | null {
  const v = input.trim().toUpperCase().replace(/\s+/g, ' ');
  if (v.length < 4 || v.length > 15 || !/^[A-Z0-9 ]+$/.test(v)) return null;
  return v;
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
