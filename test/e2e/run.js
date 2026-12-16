#!/usr/bin/env node
/**
 * E2E testlar: haqiqiy bot modullari + soxta Telegram API + test MongoDB.
 *
 *   TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm run test:e2e
 *   TEST_MONGO_URI=... node test/e2e/run.js 04        # faqat nomida "04" borlar
 *
 * Har bir test alohida, tasodifiy nomli bazada ishlaydi va oxirida o'sha baza o'chiriladi.
 * Ishchi baza (carwash) ga tegmaydi.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const base = process.env.TEST_MONGO_URI;
if (!base) {
  console.error('TEST_MONGO_URI kerak, masalan: TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm run test:e2e');
  process.exit(2);
}
const url = new URL(base);
const filter = process.argv[2] ?? '';
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.e2e.js') && f.includes(filter)).sort();
const mongoose = require(path.resolve(__dirname, '../../node_modules/mongoose'));

(async () => {
  let failed = 0;
  for (const f of files) {
    const db = `carwash_test_${f.slice(0, 2)}_${Date.now().toString(36)}`;
    url.pathname = '/' + db;
    const started = Date.now();
    const r = spawnSync(process.execPath, [path.join(__dirname, f)], {
      env: {
        ...process.env,
        MONGO_URI: url.toString(),
        ADMIN_TELEGRAM_ID: '111',
        BOT_TOKEN: '123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        NODE_ENV: 'test',
        TZ: 'Asia/Tashkent',
      },
      encoding: 'utf8',
      timeout: 5 * 60 * 1000,
    });
    const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    const ok = r.status === 0;
    if (!ok) failed++;
    console.log(`${ok ? '✔' : '✘'} ${f} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    if (!ok || process.env.VERBOSE) {
      console.log(out.split('\n').filter((l) => !l.includes('Aloqa uzildi')).map((l) => '    ' + l).join('\n'));
    }
    const conn = await mongoose.createConnection(url.toString()).asPromise();
    await conn.dropDatabase();
    await conn.close();
  }
  console.log(failed ? `\n${failed} ta test fayli muvaffaqiyatsiz` : `\nHammasi o'tdi (${files.length} ta fayl)`);
  process.exit(failed ? 1 : 0);
})();
