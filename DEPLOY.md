# Serverga o'rnatish (deploy)

Qo'llanma Ubuntu 22.04 / 24.04 uchun. Bot faqat tashqariga ulanadi (Telegram'ga long polling),
shuning uchun serverda **hech qanday port ochish shart emas** — domen, SSL, nginx kerak emas.

**Kerak bo'ladi:**
- VPS: 1 vCPU, 1 GB RAM, 10 GB disk yetadi
- @BotFather dan bot tokeni
- Adminning Telegram ID raqami (@userinfobot ga yozib bilish mumkin)

---

## 1. Serverni tayyorlash (bir marta)

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl gnupg rsync

# alohida foydalanuvchi (root ostida ishlatmang)
sudo adduser carwash
sudo usermod -aG sudo carwash
su - carwash

# firewall: faqat SSH
sudo ufw allow OpenSSH
sudo ufw enable
```

## 2. Node.js 20

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v          # v20.x
sudo npm i -g pm2
```

## 3. MongoDB

> ⚠️ MongoDB 5+ protsessorda **AVX** bo'lishini talab qiladi. Tekshirish: `grep -c avx /proc/cpuinfo`
> (0 bo'lsa — eng arzon VPS'larda shunday bo'ladi — pastdagi "AVX yo'q bo'lsa" bandiga qarang).

```bash
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | \
  sudo gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu $(lsb_release -cs)/mongodb-org/8.0 multiverse" | \
  sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt update && sudo apt install -y mongodb-org
sudo systemctl enable --now mongod
```

**Parol qo'yish** (majburiy — bu pul hisobi):

```bash
mongosh
```
```js
use admin
db.createUser({ user: "root", pwd: passwordPrompt(), roles: ["root"] })
use carwash
db.createUser({ user: "carwash", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "carwash" }] })
exit
```

`/etc/mongod.conf` da:
```yaml
net:
  bindIp: 127.0.0.1      # faqat shu serverdan
security:
  authorization: enabled
```
```bash
sudo systemctl restart mongod
```

> Parolda faqat harf va raqam ishlating (`@ : / ?` kabi belgilar MONGO_URI ni buzadi).

**AVX yo'q bo'lsa:** MongoDB Atlas'ning bepul klasteridan foydalaning (MONGO_URI `mongodb+srv://...`
ko'rinishida bo'ladi — bot buni qo'llab-quvvatlaydi) yoki Docker orqali `mongo:4.4` o'rnating.

## 4. Kodni serverga yuklash

Kompyuteringizdan (loyiha papkasida):

```bash
rsync -av --delete \
  --exclude node_modules --exclude dist --exclude .env \
  ./ carwash@SERVER_IP:~/tozacarwashbot/
```

> Keyinchalik git ishlatmoqchi bo'lsangiz: yopiq (private) repo oching, serverda
> `git clone` qiling va yangilashda `rsync` o'rniga `git pull` ishlating.
> `.env` hech qachon git'ga tushmasligi kerak (`.gitignore` da bor).

## 5. Sozlash va ishga tushirish

```bash
cd ~/tozacarwashbot
cp .env.example .env
nano .env
```
```ini
BOT_TOKEN=123456789:AA...
MONGO_URI=mongodb://carwash:PAROL@127.0.0.1:27017/carwash?authSource=carwash
ADMIN_TELEGRAM_ID=123456789
TZ=Asia/Tashkent
NODE_ENV=production
```
```bash
chmod 600 .env

npm ci
npm run build
npm test                         # unit testlar (baza kerak emas)

pm2 start ecosystem.config.js
pm2 logs carwash-bot --lines 30  # "Bot ishga tushdi: @..." chiqishi kerak

# server qayta yonganda bot o'zi ishga tushishi uchun
pm2 save
pm2 startup                      # chiqqan "sudo env PATH=..." buyrug'ini nusxalab bajaring

# loglar diskni to'ldirmasligi uchun
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 14
```

Telegramda botga `/start` yozing — admin menyusi chiqishi kerak.
Keyin [TESTING.md](TESTING.md) dagi ro'yxat bo'yicha tekshirib chiqing.

## 6. Zaxira nusxa (backup) — majburiy

```bash
chmod +x scripts/*.sh
./scripts/backup.sh              # sinab ko'rish → ~/backups/carwash/carwash-....archive.gz

crontab -e
```
```cron
# har kuni 03:15 da (server vaqti), 30 kunlik nusxalar saqlanadi
15 3 * * * /home/carwash/tozacarwashbot/scripts/backup.sh >> /home/carwash/backups/backup.log 2>&1
```

**Nusxani serverdan tashqariga ham oling** (server butunlay o'chib ketsa ham ma'lumot qolsin).
Masalan, haftada bir marta o'z kompyuteringizdan:
```bash
rsync -av carwash@SERVER_IP:~/backups/carwash/ ~/carwash-backups/
```

**Tiklash** (zarur bo'lganda; hozirgi holat ham avval saqlab qo'yiladi):
```bash
./scripts/restore.sh ~/backups/carwash/carwash-2026-12-15_0315.archive.gz
```

> Tiklashni bir marta oldindan sinab ko'ring — ishlamaydigan zaxira nusxadan foyda yo'q.

## 7. Yangilash

Kompyuteringizdan yangi kodni yuklang (4-band, `rsync`), keyin serverda:
```bash
cd ~/tozacarwashbot
./scripts/deploy.sh      # backup → npm ci → build → test → pm2 restart → loglar
```

**Orqaga qaytarish:** oldingi kodni qayta yuklab `./scripts/deploy.sh`. Agar yangi versiya
ma'lumotni buzgan bo'lsa — `scripts/restore.sh` bilan deploydan oldingi nusxaga qayting
(deploy.sh har safar avval backup oladi).

## 8. Kundalik buyruqlar

| Buyruq | Nima qiladi |
|---|---|
| `pm2 status` | Bot ishlayaptimi |
| `pm2 logs carwash-bot` | Jonli loglar (chiqish: Ctrl+C) |
| `pm2 restart carwash-bot` | Qayta ishga tushirish |
| `pm2 stop carwash-bot` | To'xtatish |
| `ls -lh ~/backups/carwash` | Zaxira nusxalar |
| `sudo systemctl status mongod` | MongoDB holati |

## 9. Muammolar

| Belgi | Sabab va yechim |
|---|---|
| Logda `401: Unauthorized` | `BOT_TOKEN` noto'g'ri yoki @BotFather'da yangilangan → `.env` ni tuzating, `pm2 restart carwash-bot` |
| Logda `409: Conflict` | Shu token bilan boshqa joyda ham bot ishlayapti (masalan, kompyuteringizda `npm run start:dev`). Bittasini to'xtating |
| `MongoDB ga ulanib bo'lmadi` | `sudo systemctl status mongod`; `MONGO_URI` dagi parol va `authSource` ni tekshiring |
| `.env sozlamalarida xato` | Qaysi qator noto'g'riligi logda yozilgan |
| Bot javob bermayapti, log toza | `pm2 status` — `online` ekanini tekshiring; internetni tekshiring: `curl -I https://api.telegram.org` |
| Eslatmalar kelmayapti | ⚙️ Sozlamalarda vaqt o'chirilmaganini tekshiring; xodim botga `/start` bosgan bo'lishi kerak; xodim botni bloklamagan bo'lishi kerak |
| Admin o'zgarishi kerak | `.env` da `ADMIN_TELEGRAM_ID` ni o'zgartirib `pm2 restart carwash-bot` |

## 10. @BotFather sozlamalari (ixtiyoriy)

- `/setjoingroups` → **Disable** (bot faqat shaxsiy chatda ishlaydi)
- `/setdescription` va `/setabouttext` — bot haqida qisqa matn
- `/setuserpic` — logotip
