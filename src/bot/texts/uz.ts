/** Botdagi barcha matnlar shu yerda */

export const BTN = {
  // admin
  income: '📥 Kirim',
  expense: '📤 Chiqim',
  kassa: '💰 Kassa',
  reports: '📋 Hisobotlar',
  vehicles: '🚐 Mashinalar',
  employees: '👷 Xodimlar',
  stats: '📊 Statistika',
  settings: '⚙️ Sozlamalar',
  // xodim
  submitReport: '📝 Hisobot topshirish',
  handover: '💵 Adminga pul berdim',
  employeeExpense: '⛽ Xarajat',
  myBalance: '👛 Mening hisobim',
  myHistory: '📜 Tarixim',
} as const;

export const T = {
  welcomeAdmin: (name: string) => `Assalomu alaykum, ${name}!\nAdmin paneli. Menyudan bo'limni tanlang 👇`,
  welcomeEmployee: (name: string) => `Assalomu alaykum, ${name}!\nMenyudan bo'limni tanlang 👇`,
  menu: "Asosiy menyu 👇",
  useMenu: "Iltimos, pastdagi menyudan foydalaning 👇",
  noAccess:
    "⛔️ Sizda bu botdan foydalanish huquqi yo'q.\nAgar siz xodim bo'lsangiz, admindan taklif havolasini so'rang.",
  inactive: "⛔️ Hisobingiz o'chirilgan. Admin bilan bog'laning.",
  genericError: "⚠️ Xatolik yuz berdi. Iltimos, qaytadan urinib ko'ring.",
  comingSoon: "🛠 Bu bo'lim keyingi bosqichda qo'shiladi.",

  conv: {
    cancel: '❌ Bekor qilish',
    cancelled: '❌ Bekor qilindi.',
    confirm: '✅ Tasdiqlash',
    sendText: 'Iltimos, matn yuboring yoki tugmani bosing.',
    chooseButton: 'Pastdagi tugmalardan birini tanlang.',
    stale: 'Bu amal allaqachon yakunlangan.',
    done: '✅ Saqlandi.',
    noChange: "ℹ️ Qiymat o'zgarmadi — hech narsa saqlanmadi.",
    confirmChange: (field: string, before: string | null, after: string | null) =>
      `✏️ <b>${field}</b>\n\nEski: <b>${before ?? '—'}</b>\nYangi: <b>${after ?? '—'}</b>\n\nO'zgartirishni tasdiqlaysizmi?`,
  },

  veh: {
    askName: "🚐 Mashina nomini kiriting.\nMasalan: <i>1-Damas</i>",
    askPlate: "🔢 Davlat raqamini kiriting.\nMasalan: <i>01 A 123 BC</i>",
    skipPlate: "⏭ Raqamsiz",
    removePlate: "🗑 Raqamni olib tashlash",
    badPlate: "Raqam noto'g'ri. Faqat lotin harflari va raqamlar (4–15 belgi).",
    confirmAdd: (name: string, plate: string | null) =>
      `🚐 Yangi mashina:\n\nNomi: <b>${name}</b>\nRaqami: <b>${plate ?? '—'}</b>\n\nQo'shishni tasdiqlaysizmi?`,
    added: (name: string) => `✅ <b>${name}</b> mashinasi qo'shildi.`,
    addEmployeeHint: "Endi unga xodim qo'shishingiz mumkin: 👷 Xodimlar → ➕ Xodim qo'shish",
    updated: '✅ Saqlandi.',
    needVehicleFirst: "🚐 Avval kamida bitta mashina qo'shing — xodim mashinaga biriktirilishi shart.",
  },

  emp: {
    askName: "👷 Xodimning ism-familiyasini kiriting.\nMasalan: <i>Ali Valiyev</i>",
    askPhone: "📞 Telefon raqamini kiriting.\nMasalan: <i>90 123 45 67</i>",
    phoneWhy: "<i>Taklif havolasi faqat shu raqam egasi uchun ishlaydi — xodim botga kirganda o'z raqamini yuboradi va ismini o'zi kiritadi.</i>",
    removePhone: "🗑 Telefonni olib tashlash",
    badPhone: "Telefon noto'g'ri. 9 ta raqam (90 123 45 67) yoki +998 bilan yozing.",
    askVehicle: (name: string) => `🚐 <b>${name}</b> qaysi mashinada ishlaydi?`,
    confirmAdd: (name: string, phone: string | null, vehicle: string) =>
      `👷 Yangi xodim:\n\nIsm: <b>${name}</b>\nTelefon: <b>${phone ?? '—'}</b>\nMashina: <b>${vehicle}</b>\n\nQo'shishni tasdiqlaysizmi?`,
    added: (name: string) => `✅ <b>${name}</b> qo'shildi.`,
    inviteMessage: (name: string, link: string, until: string) =>
      `🔗 Ushbu havolani <b>${name}</b>ga yuboring 👇\n\n${link}\n\n` +
      `Havola bir marta ishlaydi va ${until} gacha amal qiladi.`,
    tempAskVehicle: (name: string) => `🔁 <b>${name}</b>ni qaysi mashinaga vaqtincha o'tkazamiz?`,
    tempAskFrom: "📅 Qaysi kundan boshlab?\nTugmani bosing yoki sanani yozing (masalan: <i>18.12</i>).",
    tempAskTo: "📅 Qaysi kungacha (shu kun ham kiradi)?\nTugmani bosing yoki sanani yozing.",
    badDate: "Sana noto'g'ri. Masalan: 18.12 yoki 18.12.2026",
    pastDate: "O'tgan sanani tanlab bo'lmaydi.",
    beforeFrom: "Tugash sanasi boshlanish sanasidan oldin bo'lishi mumkin emas.",
    tempSummary: (name: string, vehicle: string, from: string, to: string, days: number) =>
      `🔁 <b>${name}</b>\n🚐 ${vehicle}\n📅 ${from} – ${to} (${days} kun)\n\nTasdiqlaysizmi?`,
    tempDone: "✅ Vaqtinchalik o'tkazish saqlandi.",
    noOtherVehicle: "Boshqa faol mashina yo'q. Avval mashina qo'shing.",
    notifyTemp: (vehicle: string, from: string, to: string) =>
      `🔁 ${from} – ${to} kunlari siz <b>${vehicle}</b> mashinasida ishlaysiz.`,
    notifyTempCancelled: (from: string, to: string) =>
      `ℹ️ ${from} – ${to} kunlari uchun vaqtinchalik o'tkazish bekor qilindi.`,
    notifyDefaultVehicle: (vehicle: string) => `🚐 Endi doimiy mashinangiz: <b>${vehicle}</b>.`,
  },

  rep: {
    chooseDay: '📅 Qaysi kun uchun hisobot?',
    noVehicle: "Sizga mashina biriktirilmagan. Admin bilan bog'laning.",
    askFirstCar: "🚗 Yuvilgan mashina nomini yozing.\nMasalan: <i>Malibu</i>",
    askNextCar: "🚗 Keyingi mashina nomini yozing yoki <b>✅ Saqlash</b> ni bosing.",
    askCarName: "🚗 Mashina nomi? (masalan: <i>Malibu</i>)",
    askAmount: "💰 Summani yozing (masalan: <i>180000</i> yoki <i>180k</i>).\nKeyin to'lov turini tanlaysiz.",
    askMoreAmount:
      "Yana summa bo'lsa (boshqa usulda to'langan qismi yoki chivi) — yozing.\nHammasi kiritilgan bo'lsa <b>✅ Tayyor</b> ni bosing.",
    askPayType: (amount: string) => `💰 <b>${amount}</b> — qanday to'landi?`,
    askOtherLabel: "✍️ To'lov turini yozing (masalan: <i>Uzum</i>, <i>o'tkazma</i>)",
    askOtherWhere: (label: string, amount: string) => `✍️ ${label} · <b>${amount}</b>\n\nBu pul hozir kimda?`,
    otherInHand: "💵 Xodim qo'lida (naqd)",
    otherToFirm: '🏢 Firma hisobiga tushgan',
    carDone: '✅ Tayyor',
    undoPayment: "↩️ Oxirgi summani o'chirish",
    dropCar: "🗑 Bu mashinani o'chirish",
    filterFrom: "📅 Qaysi sanadan? (masalan: <i>01.12</i> yoki <i>01.12.2026</i>)",
    filterTo: (from: string) => `📅 <b>${from}</b> dan qaysi sanagacha? (shu kun ham kiradi)`,
    excelPreparing: '📎 Excel tayyorlanmoqda...',
    excelCaption: (what: string) => `📋 Hisobotlar · ${what}`,
    unsavedCar:
      "⚠️ Mashina hali tugallanmagan.\n\"✅ Tayyor\" ni bosing yoki \"🗑 Bu mashinani o'chirish\" bilan qaytib chiqing.",
    carAdded: (name: string, sum: string) => `✅ ${name} qo'shildi (${sum}).`,
    carDropped: "🗑 Mashina o'chirildi.",
    editMoneyHint: (wash: string, tip: string) =>
      `<i>Hozirgi: moyka ${wash} · chivi ${tip}. Summalarni qaytadan kiriting.</i>`,
    confirmSubmit: (vehicle: string, date: string, body: string) =>
      `📋 <b>Tekshiring</b> — ${vehicle} · ${date}\n\n${body}\n\nHisobotni topshirasizmi?`,
    confirmYes: '✅ Ha, topshirish',
    backToEdit: "✏️ Yo'q, tahrirlashga qaytish",
    undo: "🗑 Oxirgisini o'chirish",
    save: (n: number) => `✅ Saqlash (${n} ta)`,
    unsaved: (n: number) =>
      `⚠️ ${n} ta mashina hali saqlanmagan.\n"✅ Saqlash" ni bosing yoki "❌ Bekor qilish" bilan chiqing.`,
    tooMany: (max: number) => `Bir martada ko'pi bilan ${max} ta mashina saqlanadi. Avval saqlang.`,
    badMoney: "Summani tushunmadim. Masalan: 180000, 180 000 yoki 180k",
    badPrice: "Summa 10 000 000 dan oshmasligi kerak.",
    badTip: "Chivi juda katta.",
    saved: '✅ Hisobot saqlandi.',
    askCollector: '💵 Mijozlardan pulni kim oldi?',
    noCrew: "Bu mashinada shu kuni ishlaydigan xodim yo'q. Avval xodim biriktiring.",
    askDate: "📅 Sanani yozing (masalan: <i>12.12</i> yoki <i>12.12.2026</i>)",
    askSplitAmount: (name: string, left: string) =>
      `👷 <b>${name}</b> ulushi qancha?\nTaqsimlanmagan: <b>${left}</b>`,
    splitTooMuch: (left: string) => `Taqsimlanmagan summadan ko'p bo'lishi mumkin emas (${left}).`,
    splitSummary: (lines: string) => `👥 Ulush bo'linishi:\n${lines}\n\nTasdiqlaysizmi?`,
    oneCrew: "Ekipajda bitta xodim — bo'lishga hojat yo'q.",
    notifyAdminSubmit: (name: string, vehicle: string, date: string, n: number, sum: string, tips: string, dayCars: number, daySum: string) =>
      `📝 <b>${name}</b> hisobot topshirdi\n🚐 ${vehicle} · ${date}\n` +
      `+${n} ta mashina · ${sum}${tips}\n` +
      `Mashinaning kunlik jami: ${dayCars} ta · ${daySum}`,
    notifyAdminEdit: (name: string, vehicle: string, date: string, summary: string) =>
      `✏️ <b>${name}</b> hisobotni o'zgartirdi\n🚐 ${vehicle} · ${date}\n${summary}`,
    notifyCrewEdit: (vehicle: string, date: string, summary: string) =>
      `ℹ️ Admin hisobotga o'zgartirish kiritdi\n🚐 ${vehicle} · ${date}\n${summary}`,
    view: '📋 Ko\'rish',
  },

  money: {
    askAmount: "💰 Summa? (masalan: <i>150000</i> yoki <i>150k</i>)",
    badAmount: "Summani tushunmadim. Masalan: 150000, 150 000 yoki 150k",
    askMethod: "Qanday?",
    askHandMethod: "Qanday berdingiz?",
    nothingToHand: "👛 Qo'lingizda topshiriladigan pul yo'q (yoki hammasi tasdiq kutyapti).",
    handWaiting: "⏳ Yozildi. Admin tasdiqlagach balansingiz yangilanadi.",
    noCategories: "Kategoriya yo'q. Admin ⚙️ Sozlamalarda qo'shishi kerak.",
    noHandForExpense: "👛 Qo'lingizda firma puli yo'q — xarajatni admin kassadan qiladi.",
    moreThanHand: (sum: string) => `Qo'lingizda faqat ${sum} bor.`,
    employeeHasNothing: (name: string) => `${name} qo'lida topshiriladigan pul yo'q.`,
    nobodyHasMoney: "Hech bir xodim qo'lida pul yo'q.",
    noEmployees: "Faol xodim yo'q.",
    expenseMenu: "📤 <b>Chiqim</b>\n\nTurini tanlang:",
  },

  rem: {
    button: '📝 Hisobot topshirish',
    first: (vehicle: string) =>
      `🕖 Ish kuni yakunlandi!\n<b>${vehicle}</b> bo'yicha bugungi hisobotni topshiring 👇`,
    second: (vehicle: string) =>
      `⏰ Eslatma: <b>${vehicle}</b> bo'yicha bugungi hisobot hali topshirilmagan.`,
  },

  stats: {
    choose: '📊 <b>Statistika</b>\n\nDavrni tanlang:',
    askFrom: "📅 Qaysi sanadan? (masalan: <i>01.12</i>)",
    askTo: "📅 Qaysi sanagacha? (shu kun ham kiradi)",
    tooLong: "Davr 366 kundan oshmasligi kerak.",
    future: "Kelajakdagi sanani tanlab bo'lmaydi.",
    preparing: '⏳ Excel tayyorlanmoqda...',
    excelCaption: (period: string) => `📎 Hisobot: ${period}`,
  },

  set: {
    askShare: (range: string, current: string) =>
      `💰 <b>${range}</b> mashinalar uchun yangi ulush qancha?\nHozirgi: <b>${current}</b>\n\n<i>Masalan: 85000 yoki 85k</i>`,
    askMax: (current: string, share: string) =>
      `📏 Yangi narx chegarasini yozing.\nHozirgi: <b>${current} gacha → ${share}</b>\n\n<i>Masalan: 250000 yoki 250k</i>`,
    askNewLimit:
      "➕ <b>Yangi narx chegarasi</b>\n\nQaysi narxgacha bo'lgan mashinalar uchun alohida ulush belgilaysiz?\n\n<i>Masalan: 300000 yoki 300k</i>",
    askNewShare: (range: string) => `💰 Narxi <b>${range}</b> bo'lgan mashinalar uchun ulush qancha?\n\n<i>Masalan: 85000 yoki 85k</i>`,
    confirmRules: (list: string) => `👷 <b>Yangi ulush qoidalari:</b>\n\n${list}\n\nSaqlaysizmi?`,
    badAmount: "Summani raqam bilan yozing. Masalan: 85000 yoki 85k",
    limitExists: 'Bunday narx chegarasi allaqachon bor.',
    ruleGone: "❗️ Bu qoida o'zgarib ketgan. Qaytadan urinib ko'ring.",
    askTime: (title: string, current: string) =>
      `⏰ <b>${title}</b>\nHozirgi: <b>${current}</b>\n\nYangi vaqtni yozing (masalan: <i>19:00</i>):`,
    timeOff: "🚫 O'chirish",
    badTime: "Vaqt noto'g'ri. Masalan: 19:00",
    askCategory: (kind: string) => `➕ Yangi ${kind} kategoriyasi nomi?`,
  },

  invite: {
    accepted: (name: string, vehicle: string | null) =>
      `✅ Xush kelibsiz, ${name}!\n` +
      (vehicle ? `Siz <b>${vehicle}</b> mashinasiga biriktirildingiz.\n` : '') +
      `\nHar kuni ish oxirida "${BTN.submitReport}" tugmasi orqali hisobot topshirasiz.`,
    alreadyRegistered: "Siz allaqachon ro'yxatdan o'tgansiz.",
    notFound: "❌ Taklif havolasi noto'g'ri yoki allaqachon ishlatilgan.\nAdmindan yangi havola so'rang.",
    expired: "⌛️ Taklif havolasining muddati tugagan.\nAdmindan yangi havola so'rang.",
    adminNotice: (name: string, username: string | null, vehicle: string | null, phone: string) =>
      `👷 <b>${name}</b>${username ? ` (@${username})` : ''} botga qo'shildi\n📞 ${phone}` +
      (vehicle ? `\n🚐 Mashina: ${vehicle}` : ''),
    askContact:
      "👋 Assalomu alaykum!\n\nRo'yxatdan o'tish uchun pastdagi <b>📱 Raqamni yuborish</b> tugmasini bosing.\n" +
      "<i>Raqam admin kiritgan raqamga mos kelishi kerak.</i>",
    contactBtn: '📱 Raqamni yuborish',
    useContactButton: "Raqamni yozmang — pastdagi 📱 Raqamni yuborish tugmasini bosing.",
    notOwnContact: "❗️ Faqat o'zingizning raqamingizni yuboring — 📱 Raqamni yuborish tugmasini bosing.",
    phoneOk: (phone: string) => `✅ Raqam tasdiqlandi: ${phone}`,
    askName: "👤 Ism-familiyangizni kiriting.\nMasalan: <i>Ali Valiyev</i>",
    phoneMismatch:
      "❌ Bu havola boshqa telefon raqami uchun berilgan.\nHavola sizga tegishli bo'lsa, admindan raqamingizni tekshirishni so'rang.",
    adminMismatch: (tgName: string, username: string | null, phone: string, employee: string) =>
      `⚠️ <b>${tgName}</b>${username ? ` (@${username})` : ''} (${phone}) <b>${employee}</b> uchun berilgan havola bilan kirmoqchi bo'ldi, ` +
      `lekin raqami mos kelmadi. Kiritilmadi.`,
  },
} as const;

/** HTML parse_mode uchun foydalanuvchi matnini xavfsiz qilish */
export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
