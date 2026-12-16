# Testlar

## Avtomatik testlar

```bash
npm test                                                   # unit testlar (~70 ta, baza kerak emas)
TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm run test:e2e  # e2e (10 ta ssenariy, MongoDB kerak)
TEST_MONGO_URI=mongodb://127.0.0.1:27017 node test/e2e/run.js 04   # faqat bittasi
VERBOSE=1 TEST_MONGO_URI=... npm run test:e2e              # har bir tekshiruvni ko'rsatadi
```

E2E testlar haqiqiy bot modullarini soxta Telegram API bilan ishga tushiradi. Har bir fayl
alohida vaqtinchalik bazada (`carwash_test_...`) ishlaydi va oxirida u o'chiriladi —
ishchi `carwash` bazasiga tegmaydi.

| Fayl | Nimani tekshiradi |
|---|---|
| `01-start` | /start, ruxsatlar, menyular |
| `02-vehicles-employees` | mashinalar, xodimlar, taklif havolasi, vaqtincha o'tkazish |
| `03-reports` | hisobot topshirish, ulush, tahrir, bir vaqtda tahrirlash |
| `04-money` | topshirish, tasdiqlash, xarajat, chivi himoyasi, avans, ish haqi, boshlang'ich qoldiqlar |
| `05-stats-settings` | statistika, Excel, eslatmalar, sozlamalar |
| `06…09` | suhbatdan chiqish, server qayta yonishi, eski tugmalar |
| `10-week-scenario` | 2 xodim × 7 kun: oxirida pul yo'qolmaganini tekshiradi |
| `11-report-filter` | 📋 Hisobotlar filtri: bugun / 7 / 30 kun / davr / hammasi, mashina va xodim, Excel, 20 tadan sahifalash |

---

## Telegramda qo'lda sinash (deploydan keyin, ~20 daqiqa)

Ikki telefon (yoki ikki Telegram akkaunt) kerak: **Admin** va **Xodim**.
Sinovdan keyin sinov ma'lumotlarini o'chirish uchun eng osoni — bazani tozalash
(pastda). Haqiqiy ish boshlanishidan oldin qiling.

### 1. Boshlash
- [ ] Admin: `/start` → admin menyusi (8 ta tugma)
- [ ] 🚐 Mashinalar → ➕ → "1-Damas", raqamsiz → qo'shildi
- [ ] 👷 Xodimlar → ➕ → ism, telefon, 1-Damas → **taklif havolasi** chiqdi
- [ ] Xodim: havolani ochib `/start` → "📱 Raqamni yuborish" bosadi → ism-familiyasini yozadi → xodim menyusi (5 ta tugma); adminga "qo'shildi" xabari (ism, telefon) keldi
- [ ] Havolani **boshqa raqamli** akkauntdan ochish → "❌ Bu havola boshqa telefon raqami uchun berilgan"; adminga ⚠️ ogohlantirish keldi
- [ ] Begona akkaunt `/start` → "ruxsat yo'q"

### 2. Hisobot
- [ ] Xodim: 📝 Hisobot topshirish → `Malibu` → `150000` → 💵 Naqd → `30000` → 💳 Karta → `20000` → 🎁 Chivi → ✅ Tayyor
- [ ] `Nexia` → `120k` → 💵 Naqd → ✅ Tayyor; `Gentra` → `250000` → ✍️ Boshqa → `Uzum` → 🏢 Firma hisobiga → ✅ Tayyor
- [ ] Summalar `150 000` ko'rinishida chiqdi; ✅ Saqlash (3 ta) → tekshirish oynasi → ✅ Ha, topshirish
- [ ] 💵 Adminga pul berdim → "Hammasi / Faqat moyka puli / Faqat chivi / Boshqa summa" tugmalari chiqdi
- [ ] Admin: "hisobot topshirildi" xabari keldi; ulushlar 80 000 / 80 000 / 90 000
- [ ] Admin: 📋 Hisobotlar → filtrlar (Bugun, 7 kun, 30 kun, 📅 Davr, Hammasi, mashina, xodim) → 📎 Excel keldi
- [ ] Admin: 📋 Hisobotlar → bugungi kun → Nexia narxini 130 000 ga o'zgartirish → xodimga xabar bordi

### 3. Pul
- [ ] Xodim: 👛 Mening hisobim → qo'lida 300 000, chivi 20 000
- [ ] Xodim: 💵 Adminga pul berdim → Hammasi → chivi: Chivi bermayman → Naqd → ✅
- [ ] Admin: kelgan xabarda ✅ Oldim → xodimga "qabul qildi" xabari
- [ ] Admin: 💰 Kassa → naqd 300 000 (yoki tahrirdan keyingi summa), karta 250 000
- [ ] Xodim: ⛽ Xarajat → Benzin/Gaz → qo'lidagidan ko'p summa → rad etildi
- [ ] Admin: 📤 Chiqim → Xarajat → kassadagidan ko'p summa → "Kassada yetarli pul yo'q"
- [ ] Admin: 📤 Chiqim → 💸 Avans → xodim → 50 000 → xodimga xabar bordi
- [ ] Admin: 💰 Kassa → xodim → 💼 Ish haqi / chivi → "Hammasi" → xodimga xabar; qoldiq 0
- [ ] Admin: 💰 Kassa → 📜 Yozuvlar → biror yozuvni ochib summani o'zgartirish / o'chirish

### 4. Hisobot va avtomatika
- [ ] Admin: 📊 Statistika → Bugun → raqamlar to'g'ri; 📎 Excel → fayl ochiladi
- [ ] Admin: ⚙️ Sozlamalar → 1-eslatma vaqtini hozirgi vaqtdan 2 daqiqa keyinga qo'yish →
      hisobot topshirmagan xodimga eslatma keldi (sinovdan keyin 19:00 ga qaytaring)
- [ ] Kunlik xulosa vaqtini ham shunday sinash → adminga xulosa keldi

### 5. Ishonchlilik
- [ ] Xodim hisobot yozayotganda (saqlamasdan) serverda `pm2 restart carwash-bot` →
      davom ettirsa bo'ladi
- [ ] Eski xabardagi tugmani bosish → "allaqachon yakunlangan" yoki yangilangan holat
- [ ] `./scripts/backup.sh` → fayl paydo bo'ldi

### Sinov ma'lumotlarini tozalash

> ⚠️ Barcha ma'lumot o'chadi. Faqat haqiqiy ish boshlanishidan **oldin**.

```bash
pm2 stop carwash-bot
./scripts/backup.sh                       # baribir nusxa olib qo'yamiz
mongosh "mongodb://carwash:PAROL@127.0.0.1:27017/carwash?authSource=carwash" \
  --eval 'db.getCollectionNames().forEach(c => db[c].deleteMany({}))'
pm2 start carwash-bot                     # admin, sozlamalar, kategoriyalar qayta yaratiladi
```
Keyin admin yana `/start` bosadi, xodimlar yangi taklif havolasi bilan qayta qo'shiladi.
