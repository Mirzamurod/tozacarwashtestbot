# Toza Car Wash Bot

Ko'chma avtomoyka kassasi va xodimlar hisobini yurituvchi Telegram bot (NestJS + MongoDB + grammY).
To'liq reja: [PLAN.md](PLAN.md)

## Ishga tushirish (lokal)

```bash
cp .env.example .env      # BOT_TOKEN, MONGO_URI, ADMIN_TELEGRAM_ID ni to'ldiring
npm install
npm run start:dev         # o'zgarishlarni kuzatib qayta ishga tushadi
```

Bot ishga tushganda admin, sozlamalar va kategoriyalar avtomatik yaratiladi.
Faqat shularni yozish kerak bo'lsa: `npm run build && npm run seed`.

## Serverda

To'liq qo'llanma: **[DEPLOY.md](DEPLOY.md)** (MongoDB parol bilan, pm2, zaxira nusxa, yangilash).
Qisqasi:

```bash
npm ci && npm run build && npm test
pm2 start ecosystem.config.js && pm2 save && pm2 startup
./scripts/backup.sh            # + cron
./scripts/deploy.sh            # yangilashda
```

## Buyruqlar

| Buyruq | Nima qiladi |
|---|---|
| `npm run start:dev` | Lokal ishlab chiqish |
| `npm run build` | `dist/` ga kompilyatsiya |
| `npm start` | `dist/main.js` ni ishga tushirish |
| `npm run seed` | Boshlang'ich ma'lumotlar (idempotent) |
| `npm test` | Unit testlar (baza kerak emas) |
| `TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm run test:e2e` | E2E ssenariylar — [TESTING.md](TESTING.md) |
| `./scripts/backup.sh` / `./scripts/restore.sh <fayl>` | Zaxira nusxa / tiklash |
| `./scripts/deploy.sh` | Serverda yangilash |
| `npm run typecheck` / `npm run lint` / `npm run format` | Tekshiruvlar |

## Tuzilishi

```
src/
  main.ts, seed.ts, app.module.ts
  config/        .env validatsiya (zod)
  common/        enumlar, sana (Asia/Tashkent) va pul formatlash
  database/      mongoose schemalar (users, vehicles, vehicle_assignments,
                 daily_reports, ledger, categories, settings, audit_logs)
  modules/       biznes mantiq (users, vehicles, reports, ledger — balanslar,
                 stats — statistika va Excel, settings, categories, audit, seed)
  bot/           faqat Telegram UI: handlerlar, suhbatlar, ko'rinishlar,
                 eslatmalar (reminder.service.ts), matnlar (texts/uz.ts)
test/
  unit/          parser, ulush, pul, sana, balans formulalari
  e2e/           soxta Telegram + test MongoDB bilan to'liq ssenariylar
scripts/         backup.sh, restore.sh, deploy.sh
```
