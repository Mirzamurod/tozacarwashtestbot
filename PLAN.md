# Toza Car Wash Bot — Loyiha rejasi

Ko'chma (borib yuvib beradigan) avtomoyka servisining kassasini, xodimlarining hisobotlarini va ish haqini boshqaradigan Telegram bot.

---

## 1. Qisqacha mazmuni

- Firmaning bir nechta **xizmat mashinasi** bor (Damas, Labo va h.k.). Har biriga **xodim(lar)** biriktiriladi.
- Xodimlar mijozning oldiga borib mashina yuvadi va pulni qo'lda oladi.
- Har kuni kechqurun (default **19:00**) xodim botga **kunlik hisobot** topshiradi: qaysi mashinani yuvgani, moyka narxi, choy puli va to'lov turi.
- Hisobot xodim o'sha kuni biriktirilgan **xizmat mashinasining tarixiga** yoziladi. Kim kiritgani ham saqlanadi.
- Xodim yig'gan pulni adminga topshiradi va buni botda yozadi: **"Adminga X so'm berdim"**. Admin tasdiqlaydi.
- **Choy puli (chivi) xodimniki.** Xodim xohlasa uni ham adminga topshirib qo'yishi mumkin. Shunda admin uni xodim nomidan saqlaydi va haftalik yoki oylik pul berganda qo'shib beradi.
- Admin **kirim va chiqimni** yuritadi: xarajatlar, avans, ish haqi, boshqa kirimlar. Xarajatni xizmat mashinasiga biriktirish mumkin (benzin, remont...).
- Tizim har doim quyidagilarni aniq ko'rsatib turadi:
  - **Kassada (adminda)** qancha pul borligi;
  - **Har bir xodimning qo'lida** qancha firma puli qolgani;
  - **Har bir xodimning ish haqi**: qancha ishlagani, qancha avans va oylik olgani, qancha qarzi qolgani;
  - **Har bir xizmat mashinasi** qancha ishlagani, qancha xarajat qilgani va qancha foyda keltirgani.

Bitta admin va bir nechta xodim bo'ladi. Filiallar yo'q. Loyiha vaqtinchalik, shuning uchun hamma narsa imkon qadar sodda qilinadi.

---

## 2. Texnologiyalar

| Qism | Tanlov | Nima uchun |
|---|---|---|
| Framework | **NestJS** (TypeScript) | Talab |
| Ma'lumotlar bazasi | **MongoDB** + `@nestjs/mongoose` | Talab |
| Telegram | **grammY** + `@grammyjs/conversations` + `@grammyjs/menu` | TypeScript bilan yaxshi ishlaydi, faol rivojlanyapti. Bosqichma-bosqich savol-javob (wizard) uchun `conversations` plagini juda qulay |
| Sessiya | `@grammyjs/storage-mongodb` | Bot qayta ishga tushganda ham sessiya yo'qolmaydi |
| Cron | `@nestjs/schedule` | 19:00 eslatma va kunlik hisobot uchun |
| Sana va vaqt | `dayjs` + timezone plagini | Hamma vaqt **Asia/Tashkent** bo'yicha |
| Excel | `exceljs` | Hisobotlarni eksport qilish |
| Validatsiya | `class-validator`, `zod` (config uchun) | |
| Ishga tushirish | **PM2** (yoki `docker compose`) | Serverga qo'lda deploy, CI/CD hozircha yo'q |

Bot **long polling** rejimida ishlaydi: domen va SSL kerak bo'lmaydi, qo'lda deploy qilish oson.

**Pul** har doim **butun son (so'm)** sifatida saqlanadi. Kasr ishlatilmaydi.

---

## 3. Asosiy tushunchalar va hisoblash qoidalari

### 3.1. Hisobot qatori (bitta yuvilgan mashina)
```
Malibu | moyka narxi: 180 000 | choy puli: 20 000 | to'lov: naqd
→ mijozdan jami olindi: 200 000
→ xodim ulushi: 80 000  (qoidaga ko'ra)
```

### 3.2. Xodim ulushi (ish haqi) qoidasi
Har bir yuvilgan mashina uchun:
- moyka narxi **≤ 200 000** bo'lsa, **80 000**;
- moyka narxi **> 200 000** bo'lsa, **90 000**.

Ulush **faqat moyka narxidan** hisoblanadi, choy puli hisobga kirmaydi. Narx qancha arzon bo'lmasin, 200 000 gacha bo'lsa ulush 80 000.

Qoidalar **sozlamalarda** saqlanadi (`payRules`), kod ichiga yozib qo'yilmaydi. Shuning uchun admin keyinchalik ularni o'zgartira oladi. Hisobot qatoriga ulush **yozilgan paytdagi qiymati bilan** saqlanadi. Shunda qoida keyinroq o'zgarsa ham eski hisob buzilmaydi.

### 3.2.1. Choy puli (chivi)
- Choy puli **xodimniki** va har bir xodim uchun **alohida** hisoblanadi.
- Naqd choy puli xodimning qo'lida qoladi. Xodim xohlasa uni adminga topshiradi. Buni "Adminga pul berdim" oqimida alohida qator qilib yozadi.
- Chivi hisobotda alohida summa sifatida kiritiladi va **doim xodim qo'lida** (naqd) hisoblanadi. Adminga berish: "💵 Adminga pul berdim" → [Hammasi][Faqat moyka puli][Faqat chivi][Boshqa summa].
- (Eski yozuvlarda karta bilan to'langan chivi firma hisobida — **"admindagi chivi"** bo'lib qoladi.)
- Admin xodimga pul berganda (haftalik yoki oylik), admindagi chivini qo'shib beradi. Bu `tip_payout` yozuvi bo'ladi.
- Chivi firmaning daromadi **emas**. U foydaga ham, xodim ulushiga ham qo'shilmaydi.

### 3.3. Balanslar

**1) Xodim qo'lidagi firma puli (moyka puli)**
```
= boshlang'ich qoldiq (ixtiyoriy)
+ Σ (xodim olgan naqd qatorlarning moyka narxi)        // collectedBy = xodim
− Σ (adminga topshirilgan moyka puli, tasdiqlangan)
− Σ (xodim o'z qo'lidagi puldan qilgan xarajatlar)     // ⛽ benzin va h.k.
```
Xodim xarajat summasini qo'lidagi puldan ko'p qilib kirita olmaydi.
Karta yoki Click/Payme orqali to'langan pul xodimning qo'liga tushmaydi, u to'g'ridan-to'g'ri firmaga keladi.

**2) Xodimning ish haqi balansi (firma xodimga qancha qarz)**
```
= boshlang'ich qarz (ixtiyoriy)
+ Σ (xodimga tegishli ulushlar, ya'ni qatorlardagi shares[])
− Σ (avanslar)
− Σ (to'langan ish haqi)
```

**3) Xodimning chivisi**, bu ham har bir xodim uchun alohida:
```
Qo'lidagi chivi = Σ naqd choy pullaridagi xodim ulushi − Σ adminga topshirilgan chivi
Admindagi chivi = boshlang'ich qoldiq (ixtiyoriy)
                + Σ adminga topshirilgan chivi (tasdiqlangan)
                + Σ karta/Click/Payme bilan to'langan choy pullari
                − Σ xodimga qaytarib berilgan chivi (tip_payout)
```

**4) Kassa (admindagi pul): 3 ta summa**
```
1. Umumiy summa  = admin qo'lidagi barcha pul
2. Chivisiz summa = firmaning o'z puli  = Umumiy − Chivi
3. Chivi          = Σ barcha xodimlarning "admindagi chivi"si (bu xodimlarga qaytarilishi kerak bo'lgan pul)
```
Har bir summa **naqd** va **karta** bo'yicha ham ajratib ko'rsatiladi:
```
Umumiy naqd  = boshlang'ich qoldiq + Σ topshirilgan pul (moyka + chivi) + Σ boshqa naqd kirim
             − Σ naqd chiqim (xarajat, avans, ish haqi, qaytarilgan chivi)
Umumiy karta = Σ karta/Click/Payme bilan to'langan yuvishlar (moyka + chivi) + Σ boshqa karta kirim − Σ karta chiqim
```

**Firma bo'yicha umumiy pul** = Kassaning chivisiz summasi + barcha xodimlar qo'lidagi firma puli.

**Qat'iy qoida: xodimlarning chivisini ishlatib bo'lmaydi.** Admin chiqim yozganda (xarajat, avans yoki ish haqi) summa tanlangan to'lov turidagi **chivisiz** qoldiqdan oshmasligi kerak. Oshsa, bot rad etadi:
`❌ Kassada yetarli pul yo'q. Chivisiz naqd: 300 000 (chivi 400 000 ga tegib bo'lmaydi)`.
Shu sababli admindagi chivi ham naqd va karta bo'yicha alohida hisoblanadi.

**Boshlang'ich qoldiqlar (ixtiyoriy):** bot ishga tushgan paytdagi holatni admin qo'lda kiritib qo'yishi mumkin, lekin bu shart emas:
- kassa: naqd va karta;
- har bir xodim uchun: qo'lidagi firma puli, firmaning unga qarzi, admindagi chivisi.

Bular `ledger` ga `type: 'opening'` bo'lib yoziladi va keyin tahrirlash mumkin.

### 3.4. Xizmat mashinasi foydasi (tanlangan davr uchun)
```
Daromad  = Σ moyka narxi (shu mashinaga yozilgan hisobotlar)
Xarajat  = Σ shu mashinaga biriktirilgan chiqimlar (benzin, remont, kimyo...)
Ulushlar = Σ shu mashina xodimlarining ulushlari
Foyda    = Daromad − Xarajat − Ulushlar
```

### 3.5. Xodimni xizmat mashinasiga biriktirish
- Har bir xodimning **doimiy (default)** xizmat mashinasi bo'ladi.
- Admin **vaqtinchalik almashtirish** qilishi mumkin: "Ali 15.12 dan 17.12 gacha 2-mashinada".
- Hisobot qaysi mashinaga yozilishi shunday aniqlanadi: avval o'sha sanaga to'g'ri keladigan vaqtinchalik biriktirish qidiriladi, topilmasa default mashina olinadi.
- Bitta mashinada bir nechta xodim ishlashi mumkin. Shuning uchun hisobot **xizmat mashinasi bo'yicha** yuritiladi: bitta mashinaga bir kunda bitta hisobot bo'ladi. Ekipajdagi istalgan xodim unga qator qo'sha oladi, kim qo'shgani har bir qatorda saqlanadi.
- **Ulush va chivi ekipaj a'zolari orasida teng bo'linadi.** Ekipaj deganda o'sha sanada shu mashinaga biriktirilgan xodimlar tushuniladi. Masalan, 2 kishi bo'lsa 80 000 → 40 000 + 40 000. Teng bo'linmasa, qoldiq birinchi xodimga yoziladi.
- Admin istalgan qatorda bo'linishni **qo'lda tahrirlay oladi**: masalan, bir xodimni olib tashlaydi yoki summalarni o'zgartiradi. Bunda summalar yig'indisi qatorning umumiy ulushiga teng bo'lishi shart.
- Har bir qatorda **pulni kim olgani** (`collectedBy`) saqlanadi. Default: qatorni kiritgan xodim. Shu pul o'sha xodimning qo'lidagi pulga qo'shiladi.

---

## 4. Ma'lumotlar bazasi sxemasi (MongoDB)

### `users`
```ts
{
  _id, telegramId: number (unique, sparse), fullName: string, phone?: string,
  role: 'admin' | 'employee',
  defaultVehicleId?: ObjectId,
  isActive: boolean,
  inviteToken?: string,           // xodimni bog'lash uchun deep-link
  createdAt, updatedAt
}
```

### `vehicles` (xizmat mashinalari)
```ts
{ _id, name: string /* "1-Damas" */, plateNumber?: string, isActive: boolean, note?: string, createdAt, updatedAt }
```

### `vehicle_assignments` (vaqtinchalik almashtirishlar)
```ts
{ _id, employeeId, vehicleId, dateFrom: 'YYYY-MM-DD', dateTo: 'YYYY-MM-DD', createdBy, createdAt }
```

### `daily_reports` (xodimning kunlik hisoboti)
```ts
{
  _id,
  vehicleId,
  date: 'YYYY-MM-DD',              // ish kuni (Toshkent vaqti bilan)
  crew: ObjectId[],                // o'sha kungi ekipaj (yaratilganda biriktirishlardan olinadi)
  items: [{
    _id, carName: string,          // "Malibu"
    washPrice: number,             // 180000
    tip: number,                   // 20000
    paymentType: 'cash' | 'card' | 'click_payme',
    totalShare: number,            // 80000 (yozilgan paytdagi qoida bo'yicha)
    shares:    [{ employeeId, amount }],   // default: crew orasida teng, admin tahrirlay oladi
    tipShares: [{ employeeId, amount }],   // chivi ham teng bo'linadi
    collectedBy: ObjectId,         // pulni kim oldi (default: kiritgan xodim)
    createdBy: ObjectId,           // qatorni kim kiritdi
    sharesEditedByAdmin: boolean,
  }],
  totals: { cars, washSum, tipSum, cashSum, cardSum, shareSum },  // saqlashda qayta hisoblanadi
  submittedBy: ObjectId[],         // ekipajdan kimlar "yakunladi"
  createdBy, updatedBy, createdAt, updatedAt, deletedAt?
}
// index: { vehicleId: 1, date: 1 } unique (deletedAt=null)
```
Bitta mashinaga bir kunda **bitta hisobot** bo'ladi. Ekipajdagi har bir xodim unga o'z qatorlarini qo'shadi va boshqalar kiritgan qatorlarni ham ko'radi.

### `ledger` (barcha pul harakatlari: kirim, chiqim, topshirish)
```ts
{
  _id,
  type: 'handover'       // xodim → admin, moyka puli (naqd)
      | 'tip_handover'   // xodim → admin, chivi (saqlab qo'yish uchun)
      | 'income'         // boshqa kirim
      | 'expense'        // oddiy xarajat
      | 'advance'        // xodimga avans
      | 'salary'         // xodimga ish haqi
      | 'tip_payout'     // admin xodimga saqlab qo'ygan chivisini qaytardi
      | 'opening',       // boshlang'ich qoldiq (ixtiyoriy)
  amount: number,
  paidFrom: 'kassa' | 'employee_cash',   // expense uchun: admin kassasidanmi yoki xodim qo'lidagi pulidanmi
  openingKind?: 'kassa' | 'employee_hand' | 'employee_salary' | 'employee_tip',  // type=opening uchun
  groupId?: string,                // bitta amalda yaratilgan yozuvlarni bog'laydi (masalan, moyka puli + chivi topshirish)
  method: 'cash' | 'card',
  categoryId?: ObjectId,           // expense/income uchun
  employeeId?: ObjectId,           // handover/advance/salary uchun
  vehicleId?: ObjectId,            // xarajat mashinaga tegishli bo'lsa
  status: 'pending' | 'confirmed' | 'rejected',  // handover/tip_handover uchun; qolganlari darhol confirmed
  date: 'YYYY-MM-DD',
  note?: string,
  createdBy, updatedBy, createdAt, updatedAt, deletedAt?
}
```
Balanslar alohida joyda saqlanmaydi: ular har doim `daily_reports` va `ledger` dan **aggregation** orqali hisoblanadi. Shunda ular hech qachon "sinxrondan chiqib" qolmaydi va multi-document transaction kerak bo'lmaydi. Ma'lumotlar hajmi kichik, shuning uchun tezlik muammo bo'lmaydi.

### `categories`
```ts
{ _id, name: string, kind: 'expense' | 'income', isActive: boolean }
// seed: Benzin/Gaz, Remont, Kimyo/Shampun, Suv, Jihoz, Ijara, Kommunal, Boshqa | Kirim: Boshqa kirim
```
Avans va ish haqi alohida `type` sifatida saqlanadi, lekin "Chiqim" menyusida ular kategoriya kabi tugma bo'lib chiqadi.

### `settings` (bitta hujjat)
```ts
{
  payRules: [{ maxPrice: 200000, share: 80000 }, { maxPrice: null, share: 90000 }],
  reportReminderTime: '19:00',
  secondReminderTime: '21:00',
  adminDailySummaryTime: '22:00',
  timezone: 'Asia/Tashkent'      // boshlang'ich qoldiqlar ledger'da (type: 'opening')
}
```

### `audit_logs` (o'zgarishlar tarixi)
```ts
{ _id, entity: 'daily_report' | 'ledger' | 'user' | 'vehicle' | ..., entityId, action: 'create' | 'update' | 'delete',
  before?: object, after?: object, userId, at }
```
Har bir create, edit va delete shu yerga yoziladi. O'chirish **soft delete** (`deletedAt`) bo'ladi.

---

## 5. Rollar va ruxsatlar

| Amal | Admin | Xodim |
|---|---|---|
| Kunlik hisobot topshirish | ✅ (xodim nomidan) | ✅ (o'zi uchun) |
| O'z hisobotini tahrirlash | ✅ istalgan vaqtda | ✅ faqat o'sha kuni (00:00 gacha) |
| "Adminga pul berdim" | ✅ (to'g'ridan-to'g'ri, tasdiqsiz) | ✅ (admin tasdiqlashi kerak) |
| Qo'lidagi puldan xarajat (⛽) | ✅ (xodim nomidan) | ✅ (adminga xabar boradi) |
| Ulush bo'linishini tahrirlash | ✅ | ❌ |
| O'z balansini ko'rish | — | ✅ |
| Kirim/chiqim, avans, ish haqi | ✅ | ❌ |
| Mashinalar, xodimlar, biriktirish | ✅ | ❌ |
| Statistika, Excel, sozlamalar | ✅ | ❌ |

- Admin `.env` dagi `ADMIN_TELEGRAM_ID` orqali aniqlanadi.
- Tartib shunday: **avval mashina qo'shiladi, keyin xodim**. Xodim faqat invite havola orqali qo'shiladi va **mashinaga biriktirilishi shart**.
  - Admin: 👷 Xodimlar → ➕ Xodim qo'shish → ism → telefon (**majburiy**) → **mashina tanlash (majburiy)**.
  - Agar hali birorta faol mashina bo'lmasa, bot "Avval mashina qo'shing" deydi va [🚐 Mashina qo'shish] tugmasini ko'rsatadi.
  - Bot `t.me/<bot>?start=inv_<token>` havolasini beradi. Admin uni xodimga yuboradi.
  - Xodim havolani bosadi va **📱 o'z kontaktini yuboradi** (Telegram tasdiqlagan raqam). Raqam admin kiritgan raqamga mos kelmasa, havola ishlamaydi va adminga ogohlantirish boradi.
  - Raqam mos kelsa, xodim **ism-familiyasini o'zi kiritadi**, `telegramId` bog'lanadi va ikkala tomonga xabar boradi.
  - Token **bir martalik** va **7 kun** amal qiladi. Admin havolani qayta yaratishi mumkin.
- Ro'yxatda yo'q odam botga yozsa, bot "Ruxsat yo'q" deb javob beradi.

---

## 6. Bot oqimlari

### 6.1. Xodim menyusi
```
📝 Hisobot topshirish   💵 Adminga pul berdim
⛽ Xarajat              👛 Mening hisobim
📜 Tarixim
```

**📝 Hisobot topshirish.** Har bir mashina qadamma-qadam kiritiladi:

1. Xodim **mashina nomini** yozadi (masalan `Malibu`).
2. **Summani** yozadi (`150000`, `150k`, `150 000`) va to'lov turini tugma bilan tanlaydi: [💵 Naqd][💳 Karta][📱 Click][📱 Payme][🎁 Chivi][✍️ Boshqa].
   - **✍️ Boshqa** — xodim turini o'zi yozadi (masalan `Uzum`), keyin "Bu pul hozir kimda?" [💵 Xodim qo'lida][🏢 Firma hisobiga] deb so'raladi.
   - **🎁 Chivi** — bu summa choy puli; u doim xodim qo'lida (naqd) hisoblanadi.
3. Summa + turi **bir necha marta** kiritilishi mumkin: moyka puli turli usullarda (masalan 150 000 naqd + 30 000 karta) va chivi alohida. Moyka narxi = moyka to'lovlari yig'indisi.
4. [✅ Tayyor] — mashina ro'yxatga qo'shiladi; [↩️ Oxirgi summani o'chirish], [🗑 Bu mashinani o'chirish].

Kassa hisobida: naqd va "Boshqa (xodim qo'lida)" — xodim qo'lidagi pul; karta, Click, Payme va "Boshqa (firma hisobiga)" — firma hisobi. Barcha summalar `100 000` ko'rinishida chiqadi.

Oxirida bot **ko'rib chiqish** oynasini ko'rsatadi: ro'yxat, jami summa va ulush. Ekipajda 2 kishi bo'lsa, ulush qanday bo'linishi ham ko'rinadi: `ulush 80 000 → Ali 40 000, Vali 40 000`. Tugmalar: [✅ Tasdiqlash][✏️ Tahrirlash][❌ Bekor qilish]. Tasdiqlangandan keyin hisobot saqlanadi va adminga xabar boradi:
`Ali (1-Damas) hisobot topshirdi: 6 ta mashina, 1 140 000 so'm.`

**💵 Adminga pul berdim.** Bot avval xodim qo'lidagi pulni ko'rsatadi:
```
Qo'lingizda: moyka puli 850 000, chivi 60 000
```
Keyin ikki narsani so'raydi:
1. "Qancha **moyka puli** berdingiz?" (default: 850 000, ya'ni hammasi)
2. "**Chivi** ham berasizmi?" [Yo'q][Hammasini (60 000)][Boshqa summa]

Ikkala yozuv bitta `groupId` bilan `pending` holatida saqlanadi. Adminga xabar boradi:
`Ali: moyka puli 850 000 + chivi 60 000` [✅ Oldim][❌ Olmadim]

**⛽ Xarajat.** Xodim o'z qo'lidagi firma pulidan xarajat qiladi. Kategoriya tanlanadi ([Benzin/Gaz][Kimyo][Suv][Remont][Boshqa]) → summa → izoh (ixtiyoriy). Xarajat avtomatik ravishda xodimning o'sha kungi mashinasiga yoziladi va qo'lidagi pulni kamaytiradi. Summa qo'lidagi puldan oshsa, bot rad etadi. Adminga xabar boradi: `Ali (1-Damas): ⛽ Benzin 150 000`. Admin xarajatni tahrirlashi yoki o'chirishi mumkin.

**👛 Mening hisobim.** Bot quyidagilarni ko'rsatadi:
- qo'limdagi firma puli;
- shu oyda ishlagan ulushim, olgan avanslarim, olgan oyligim va firmaning menga qarzi;
- chivi: qo'limdagisi, admindagisi va shu oyda jami yig'ilgani.

**📜 Tarixim.** Oxirgi hisobotlar va pul topshirishlar, kunlar bo'yicha.

### 6.2. Admin menyusi
```
📥 Kirim          📤 Chiqim
💰 Kassa          📋 Hisobotlar
🚐 Mashinalar     👷 Xodimlar
📊 Statistika     ⚙️ Sozlamalar
```

- **📥 Kirim.** Kategoriya → summa → naqd/karta → izoh (ixtiyoriy) → tasdiqlash.
- **📤 Chiqim.** Kategoriya tanlanadi: [Benzin][Remont][Kimyo]...[**Avans**][**Ish haqi**].
  - Oddiy xarajat: summa → naqd/karta → xizmat mashinasi (ixtiyoriy) → izoh → tasdiqlash.
  - **Avans:** xodim tanlanadi → bot uning balansini ko'rsatadi → summa → tasdiqlash.
  - **Ish haqi:** xodim tanlanadi → bot ko'rsatadi: `Ishlagan: 2 400 000, avans: 500 000, olgan: 1 000 000, qarz: 900 000 | Admindagi chivisi: 140 000` → ish haqi summasi (default: qarzning hammasi) → "Chivini ham qo'shib berasizmi?" [Ha, 140 000][Yo'q][Boshqa summa] → yakuniy ko'rinish: `Jami beriladi: 1 040 000 (ish haqi 900 000 + chivi 140 000)` → tasdiqlash. Natijada `salary` va `tip_payout` yozuvlari yaratiladi.
  - Admin faqat chivini qaytarishi ham mumkin, buning uchun chiqim menyusida alohida **[Chivi qaytarish]** tugmasi bo'ladi.
- **💰 Kassa:**
  ```
  💰 Umumiy:      5 300 000   (naqd 3 100 000 | karta 2 200 000)
  🏢 Chivisiz:    4 900 000
  🎁 Chivi:         400 000   (Ali 140 000, Vali 260 000)
  👷 Xodimlar qo'lida: Ali 850 000, Vali 0
  ```
  Pastda tasdiqlanmagan topshirishlar ro'yxati ko'rsatiladi.
- **📋 Hisobotlar.** Filtr: [Bugun][7 kun][30 kun] / [📅 Davr][Hammasi] / [🚐 mashina][👷 xodim] / [📎 Excel] → kunlar ro'yxati (20 tadan sahifalab; filtr admin hujjatida saqlanadi) → kun → mashinalar ro'yxati (✅ topshirgan / ⏳ topshirmagan) → hisobot ochiladi → [✏️ Qatorni tahrirlash][👥 Ulushni bo'lish][➕ Qator qo'shish][🗑 O'chirish][📜 O'zgarishlar tarixi]. Admin xodim nomidan ham hisobot kiritishi mumkin.
- **🚐 Mashinalar.** Ro'yxat, qo'shish va tahrirlash. Mashina sahifasida: biriktirilgan xodimlar, **tarix** (kunlar bo'yicha yuvishlar va kim kiritgani), xarajatlar, davr bo'yicha foyda.
- **👷 Xodimlar.** Ro'yxat, qo'shish (invite havola bilan, mashina tanlash majburiy) va tahrirlash. Default mashinani o'zgartirish, **vaqtinchalik almashtirish** (mashina va sanadan-sanagacha), o'chirish (nofaol qilish). Xodim sahifasida: balanslar va tarix.
- **📊 Statistika.** Davr tanlanadi (bugun, kecha, shu hafta, shu oy, o'tgan oy yoki sanadan-sanagacha) → umumiy natija:
  - yuvilgan mashinalar soni, jami daromad, choy pullari;
  - kategoriyalar bo'yicha chiqimlar;
  - xodimlarga hisoblangan ulushlar;
  - **sof foyda**;
  - xizmat mashinalari bo'yicha alohida jadval;
  - xodimlar bo'yicha alohida jadval;
  - [📎 Excel yuklab olish].
- **⚙️ Sozlamalar.** Ulush qoidalari, eslatma vaqtlari, chiqim va kirim kategoriyalari, **boshlang'ich qoldiqlar** (ixtiyoriy): kassa (naqd va karta) hamda har bir xodim uchun.

### 6.3. Avtomatik xabarlar (cron, Asia/Tashkent)
| Vaqt | Nima |
|---|---|
| 19:00 | Barcha faol xodimlarga: "Bugungi hisobotni topshiring" [📝 Hisobot topshirish] |
| 21:00 | Hali topshirmaganlarga qayta eslatma |
| 22:00 | Adminga **kunlik xulosa**: kim nechta mashina yuvdi, jami daromad, chiqimlar, kim topshirmagan, tasdiqlanmagan topshirishlar, xodimlar qo'lidagi pul |

Vaqtlar sozlamalardan o'qiladi.

---

## 7. Loyiha tuzilishi

```
src/
  main.ts
  app.module.ts
  config/                 # env validatsiya (zod), config service
  common/
    money.util.ts         # "150k", "150 000" ni parse qilish, 1 234 000 formatlash
    date.util.ts          # dayjs + Asia/Tashkent, "ish kuni" hisoblash
    pay-rule.util.ts      # ulushni hisoblash
  database/
    schemas/              # mongoose schemalar (4-bo'lim)
    seed.ts               # kategoriyalar, settings, admin
  modules/
    users/                # xodimlar, invite
    vehicles/             # mashinalar, biriktirishlar, "bu sanada qaysi mashina"
    reports/              # kunlik hisobotlar (CRUD + totals)
    ledger/               # kirim/chiqim/topshirish/avans/ish haqi
    balances/             # aggregation: kassa, xodim qo'lidagi pul, ish haqi balansi
    stats/                # davr bo'yicha statistika
    export/               # exceljs
    audit/                # audit log (servislar orqali chaqiriladi)
    settings/
    scheduler/            # cron joblar
  bot/
    bot.module.ts
    bot.service.ts        # grammY Bot, middleware'lar, polling start/stop
    context.ts            # custom Context turi (user, session)
    middlewares/          # auth (users jadvalidan rolni aniqlash), error handler, logging
    keyboards/
    texts/uz.ts           # barcha matnlar bir joyda
    conversations/
      employee/           # report.conversation.ts, handover.conversation.ts
      admin/              # income, expense, advance, salary, vehicle, employee, edit-report...
    handlers/
      employee.handler.ts
      admin.handler.ts
```

Asosiy qoida: **bot qatlami faqat UI**. U savol beradi va tugmalarni ko'rsatadi. Barcha mantiq, hisob-kitob va audit `modules/*` servislarida bo'ladi. Shunda kelajakda web-admin panel qo'shilsa, servislardan qayta foydalanish mumkin.

---

## 8. Bosqichma-bosqich ish rejasi

### 1-bosqich: Asos ✅
- [x] NestJS loyiha, ESLint/Prettier, `.env` + config validatsiya
- [x] MongoDB ulanishi, barcha schemalar, indexlar
- [x] Seed: admin, kategoriyalar, settings
- [x] grammY integratsiyasi (polling), auth middleware, xatolarni ushlash
- [x] `/start`, rolga qarab menyu, invite deep-link

### 2-bosqich: Mashinalar va xodimlar ✅
- [x] Mashina CRUD (bot orqali)
- [x] Xodim CRUD, invite havola (bir martalik, 7 kun), mashina tanlash majburiy
- [x] Vaqtinchalik biriktirish va `getVehicleForEmployeeOnDate()`

### 3-bosqich: Kunlik hisobot (eng muhim qism) ✅
- [x] Pul parser (`150k`, `150 000`); hisobot: nom → summa + to'lov turi tugmasi (bir necha marta, chivi alohida)
- [x] Ulush hisoblash (settings dan qoida) va ekipaj orasida teng bo'lish
- [x] Xodim hisobot oqimi: qadamma-qadam (bir mashinaga bir necha to'lov), preview, tasdiqlash
- [x] Admin: ulush bo'linishini tahrirlash
- [x] Adminga bildirishnoma
- [x] Hisobotni tahrirlash (xodim o'sha kuni, admin doim) va audit log
- [x] Mashina tarixi

### 4-bosqich: Pul harakatlari ✅
- [x] Xodim "Adminga pul berdim" (moyka puli + ixtiyoriy chivi) → admin tasdiqlaydi yoki rad etadi
- [x] Xodim "⛽ Xarajat" (qo'lidagi puldan)
- [x] Admin: kirim, chiqim (mashinaga biriktirish bilan), avans, ish haqi + chivi qaytarish
- [x] Chivini himoya qilish: chivisiz qoldiqdan oshadigan chiqimni rad etish
- [x] Boshlang'ich qoldiqlar (ixtiyoriy)
- [x] Yozuvlarni tahrirlash va o'chirish (soft) + audit
- [x] Balanslar servisi: kassa (umumiy / chivisiz / chivi, naqd va karta), xodim qo'lidagi pul, ish haqi balansi, har bir xodimning chivisi
- [x] "💰 Kassa" va "👛 Mening hisobim" ekranlari

### 5-bosqich: Hisobotlar va avtomatlashtirish ✅
- [x] Statistika: davr tanlash, umumiy, mashinalar va xodimlar bo'yicha
- [x] Excel eksport (varaqlar: Umumiy, Yuvishlar, Kunlar, Mashinalar, Xodimlar, Kirim-chiqim)
- [x] Cron: 19:00 va 21:00 eslatma, 22:00 admin xulosasi (vaqtlar sozlamadan, o'chirish mumkin)
- [x] Sozlamalar ekrani: ulush qoidalari, eslatma vaqtlari, kirim/chiqim kategoriyalari

> 5-bosqich 4-bosqichdan oldin qilindi; 4-bosqich bilan statistika, Excel va kunlik xulosa
> (kassa va xodimlar qo'lidagi pul bilan) to'liq ishlaydi.

### 6-bosqich: Sinov va deploy ✅ (serverga o'rnatish — egasi tomonidan)
- [x] Unit testlar: parser, ulush, pul, sana, balans formulalari (`npm test`)
- [x] E2E ssenariylar, shu jumladan 2 xodim × 1 hafta: avans, topshirish, tahrir, ish haqi — pul yo'qolmasligi tekshiriladi (`npm run test:e2e`)
- [x] Telegramda qo'lda sinash ro'yxati ([TESTING.md](TESTING.md))
- [x] Deploy tayyorgarligi: `ecosystem.config.js`, `scripts/backup.sh` / `restore.sh` / `deploy.sh`, [DEPLOY.md](DEPLOY.md)
- [x] O'chirilgan xodim: yopilmagan hisob haqida ogohlantirish, keyin ham hisob-kitob qilish mumkin
- [ ] Serverga o'rnatish va Telegramda qo'lda sinash (DEPLOY.md → TESTING.md)

---

## 9. Deploy (qo'lda)

To'liq qo'llanma: [DEPLOY.md](DEPLOY.md) — Node 20, MongoDB (parol bilan, faqat 127.0.0.1),
pm2 (`ecosystem.config.js`, bitta nusxa), har kungi zaxira nusxa (`scripts/backup.sh` + cron,
serverdan tashqariga ham nusxa), yangilash (`scripts/deploy.sh`: backup → build → test → restart),
tiklash (`scripts/restore.sh`). Bot hech qanday port ochmaydi.

---

## 10. Muhim nozik joylar

- **Ish kuni:** hisobot sanasi Toshkent vaqti bo'yicha olinadi. Xodim hisobotni 00:30 da topshirsa ham, uni kechagi kunga yozish mumkin bo'lishi kerak. Buning uchun bot "Bugun uchunmi, kecha uchunmi?" deb so'raydi (faqat 00:00–05:00 oralig'ida).
- **Ikki marta bosish:** tasdiqlash tugmasi ikki marta bosilsa, yozuv ikki marta saqlanmasligi kerak (idempotent `confirm`).
- **Eski xabardagi tugmalar:** eski xabardagi tugma bosilsa, bot yozuvning hozirgi holatini tekshiradi.
- **Tahrir qilinganda ulush qayta hisoblanadi**, lekin qoida **hisobot sanasidagi** emas, **hozirgi** sozlamalardan olinadi. Agar bu noto'g'ri bo'lsa, settings tarixini saqlash kerak bo'ladi (hozircha shart emas).
- **Nofaol qilingan xodim** tarixi va balansi saqlanib qoladi. Firmaning unga qarzi qolgan bo'lsa, admin ogohlantiriladi.

---

## 11. Savollar

✅ Hal bo'lgan savollar:
- Choy puli xodimniki, xohlasa adminga topshiradi (3.2.1-bo'lim).
- Ulush faqat moyka narxidan hisoblanadi: 200 000 gacha bo'lsa → 80 000, undan ko'p bo'lsa → 90 000.
- 2 xodim bo'lsa, ulush va chivi teng bo'linadi, admin tahrirlay oladi (3.5-bo'lim).
- Xodim o'z qo'lidagi puldan xarajat qila oladi (⛽).
- Boshlang'ich qoldiqlar ixtiyoriy, admin qo'lda kiritadi.
- Xodimlarning chivisini xarajatga ishlatib bo'lmaydi, bot rad etadi.

Javob berilmagan savollar. Hozircha ⭐ belgili variant olindi:
1. **Karta yoki Click/Payme bilan to'langan pul** firmaning kartasiga tushadimi yoki xodimning kartasiga? ⭐ Firmaning kartasiga.
2. **Xodim pulni adminga kartaga o'tkazib berishi mumkinmi?** ⭐ Ha. "Adminga pul berdim" oqimida [Naqd][Kartaga] tanlanadi.
