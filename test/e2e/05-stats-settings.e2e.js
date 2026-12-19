const { setup, d, req } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup();
  const { send, click, check, conn, app } = h;
  const A = 111, ALI = 333, VALI = 444, SARDOR = 555;
  const du = d('common/date.util');
  const vehicles = app.get(d('modules/vehicles/vehicles.service').VehiclesService);
  const users = app.get(d('modules/users/users.service').UsersService);
  const reports = app.get(d('modules/reports/reports.service').ReportsService);

  await send(A, '/start', 'Bobur');
  const admin = await conn.collection('users').findOne({ telegramId: A });
  const adminActor = { id: String(admin._id), role: 'admin' };
  const damas = await vehicles.create({ name: '1-Damas', plateNumber: null }, admin._id);
  const labo = await vehicles.create({ name: '2-Labo', plateNumber: null }, admin._id);
  const mk = async (name, vid, tg) => { const u = await users.createEmployee({ fullName: name, phone: null, defaultVehicleId: vid }, admin._id); await conn.collection('users').updateOne({ _id: u._id }, { $set: { telegramId: tg } }); return u; };
  const ali = await mk('Ali', damas._id, ALI), vali = await mk('Vali', damas._id, VALI), sardor = await mk('Sardor', labo._id, SARDOR);
  const today = du.todayKey(), yesterday = du.addDays(today, -1);
  const item = (carName, washPrice, tip = 0, paymentType = 'cash') => ({ carName, washPrice, tip, paymentType });

  // kecha: Damas 3 ta (Ali topshirgan), Labo 1 ta (admin kiritgan)
  const rY = await reports.getOrCreate(damas._id, yesterday, ali._id);
  await reports.addItems(rY._id, [item('Malibu', 180000, 20000), item('Nexia', 120000), item('Gentra', 250000, 10000, 'card')], { id: String(ali._id), role: 'employee' }).catch(async (e) => {
    // 05:00 dan keyin xodim kechagisini kirita olmaydi — admin nomidan
    await reports.addItems(rY._id, [item('Malibu', 180000, 20000), item('Nexia', 120000), item('Gentra', 250000, 10000, 'card')], adminActor, { collectedBy: String(ali._id) });
  });
  const rYL = await reports.getOrCreate(labo._id, yesterday, admin._id);
  await reports.addItems(rYL._id, [item('Spark', 100000)], adminActor);
  // bugun: faqat Damas 1 ta (admin kiritgan → topshirilmagan hisoblanadi), Labo yo'q
  const rT = await reports.getOrCreate(damas._id, today, admin._id);
  await reports.addItems(rT._id, [item('Cobalt', 150000)], adminActor);

  // kirim-chiqim (4-faza tayyor bo'lmagani uchun to'g'ridan-to'g'ri)
  const cat = await conn.collection('categories').findOne({ name: 'Benzin/Gaz' });
  const L = (doc) => conn.collection('ledger').insertOne({ method: 'cash', paidFrom: 'kassa', openingKind: null, categoryId: null, employeeId: null, vehicleId: null, status: 'confirmed', groupId: null, note: null, createdBy: admin._id, updatedBy: null, deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...doc });
  await L({ type: 'expense', amount: 150000, categoryId: cat._id, vehicleId: damas._id, date: yesterday });
  await L({ type: 'income', amount: 50000, date: yesterday });
  await L({ type: 'advance', amount: 100000, employeeId: ali._id, date: yesterday });
  await L({ type: 'expense', amount: 999999, date: yesterday, status: 'pending' }); // tasdiqlanmagan — hisobga kirmaydi
  await L({ type: 'expense', amount: 777777, date: yesterday, deletedAt: new Date() }); // o'chirilgan

  // ── period util
  const p = du.periodOf('week', '2026-12-17'); // payshanba
  check('shu hafta (dushanbadan)', p.from === '2026-12-14' && p.to === '2026-12-17', p);
  const lm = du.periodOf('lastmonth', '2026-03-15');
  check("o'tgan oy (fevral)", lm.from === '2026-02-01' && lm.to === '2026-02-28', lm);
  check('parseTimeInput', ['19', '19:00', '1900', '9:5', '930', '25:00'].map(du.parseTimeInput).join() === '19:00,19:00,19:00,09:05,09:30,', ['19', '19:00', '1900', '9:5', '930', '25:00'].map(du.parseTimeInput));

  // ── statistika (kecha)
  let r = await send(A, '📊 Statistika');
  check('davr menyusi', has(r, 'Davrni tanlang') && has(r, "O'tgan oy"), r);
  r = await click(A, 'st:p:yesterday');
  // moyka 650 000, chivi 30 000, ulush 80+80+90+80=330 000, xarajat 150 000, kirim 50 000 → foyda 650+50-150-330 = 220 000
  check('kecha: 4 ta, 650 000', has(r, 'Yuvilgan mashinalar: <b>4</b>') && has(r, 'Moyka daromadi: <b>650 000</b>'), r);
  check('xarajat (faqat tasdiqlangan, o\'chirilmagan) + kategoriya', has(r, 'Xarajatlar: 150 000') && has(r, 'Benzin/Gaz: 150 000'), r);
  check('sof foyda 220 000', has(r, 'Sof foyda: 220 000'), r);
  check('avans ko\'rinadi', has(r, 'Berilgan avans: 100 000'), r);
  const yc = yesterday.replace(/-/g, '');
  r = await click(A, `st:v:${yc}${yc}`);
  // Damas: 550 000 − 150 000 − 250 000 = 150 000; Labo: 100 000 − 0 − 80 000 = 20 000
  check('mashinalar: Damas foyda 150 000, Labo 20 000', has(r, '1-Damas') && has(r, 'foyda <b>150 000') && has(r, 'foyda <b>20 000'), r);
  r = await click(A, `st:e:${yc}${yc}`);
  // Ali: (40+40+45) = 125 000, Vali 125 000, Sardor 80 000
  check('xodimlar: Ali 125 000 + avans', has(r, 'Ali') && has(r, 'ulush <b>125 000') && has(r, 'avans 100 000') && has(r, 'ulush <b>80 000'), r);

  r = await click(A, 'st:pick');
  check("sanadan: ❌ o'rniga ⬅️ Orqaga", has(r, '⬅️ Orqaga') && !has(r, '❌') && has(r, 'editMessageReplyMarkup'), r);
  r = await click(A, 'st:menu');
  check('orqaga → statistika', has(r, 'Statistika'), r);
  await click(A, 'st:pick');
  r = await send(A, du.formatDateKey(yesterday));
  check("sanagacha: ⬅️ Orqaga", has(r, 'Qaysi sanagacha') && has(r, '⬅️ Orqaga') && !has(r, '❌'), r);
  r = await send(A, du.formatDateKey(today));
  check('oraliq: kecha–bugun = 5 ta', has(r, 'Yuvilgan mashinalar: <b>5</b>') && has(r, '(2 kun)'), r);

  // ── Excel
  r = await click(A, `st:x:${yc}${du.todayKey().replace(/-/g, '')}`);
  check('Excel yuborildi', h.calls.some((c) => c.method === 'sendDocument'), h.calls.map((c) => c.method));
  const ExcelJS = req('exceljs');
  const buf = await app.get(d('modules/stats/export.service').ExportService).build({ from: yesterday, to: today });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  const names = wb.worksheets.map((w) => w.name);
  check('6 ta varaq', names.join() === 'Umumiy,Yuvishlar,Kunlar,Mashinalar,Xodimlar,Kirim-chiqim', names);
  check('Yuvishlar: 5 qator + sarlavha', wb.getWorksheet('Yuvishlar').rowCount === 6, wb.getWorksheet('Yuvishlar').rowCount);
  const kc = wb.getWorksheet('Kirim-chiqim');
  check('Kirim-chiqim: 3 tasdiqlangan yozuv', kc.rowCount === 4, kc.rowCount);
  const sofRow = wb.getWorksheet('Umumiy').getRows(1, 30).find((row) => row.getCell(1).value === 'SOF FOYDA');
  check('Excel: sof foyda 220 000 (bugungi 150k − 80k = +70k → 290 000)', sofRow && sofRow.getCell(2).value === 290000, sofRow && sofRow.getCell(2).value);

  // ── sozlamalar: ulush qoidalari
  r = await send(A, '⚙️ Sozlamalar');
  check('sozlamalar', has(r, '200 000 gacha → <b>80 000') && has(r, '200 000 dan qimmat → <b>90 000') && has(r, '19:00'), r);
  r = await click(A, 'set:rules');
  check("qoidalar ro'yxati: tugmalar bilan, matn formatisiz", has(r, '1. 200 000 gacha') && has(r, '✏️ 200 000 gacha → 80 000') && has(r, "➕ Narx chegarasi qo'shish") && !has(r, '* 90000'), r);
  const rulesNow = async () => (await conn.collection('settings').findOne()).payRules.map((x) => [x.maxPrice, x.share]);

  // ➕ yangi chegara
  r = await click(A, 'set:r:add');
  check("qo'shish: orqaga tugmasi, ❌ yo'q", has(r, '⬅️ Orqaga') && !has(r, '❌'), r);
  r = await send(A, '200000');
  check('mavjud chegara rad', has(r, 'allaqachon bor'), r);
  r = await send(A, '300000');
  check('ulush so\'raldi (200 000 dan 300 000 gacha)', has(r, '200 000 dan 300 000 gacha'), r);
  r = await send(A, 'abc');
  check("noto'g'ri summa rad", has(r, 'raqam bilan'), r);
  r = await send(A, '85k');
  check("tasdiq: yangi ro'yxat", has(r, '300 000 dan qimmat → <b>90 000') && has(r, '✅ Tasdiqlash'), r);
  await click(A, 'c:ok');
  check('qoida qo\'shildi', JSON.stringify(await rulesNow()) === JSON.stringify([[200000, 80000], [300000, 85000], [null, 90000]]), await rulesNow());

  // 💰 ulush, 📏 chegara
  r = await click(A, 'set:r:0');
  check('qoida kartochkasi', has(r, '💰') && has(r, '📏') && has(r, '🗑') && has(r, '⬅️ Orqaga'), r);
  r = await click(A, 'set:r:2');
  check("oxirgi qoida: chegara/o'chirish yo'q", has(r, '💰') && !has(r, '📏') && !has(r, '🗑'), r);
  await click(A, 'set:r:0:s');
  r = await send(A, '70k');
  check('ulush tasdig\'i', has(r, 'Eski') && has(r, '80 000') && has(r, '70 000'), r);
  await click(A, 'c:ok');
  await click(A, 'set:r:0:m');
  r = await send(A, '300000');
  check('chegara takror rad', has(r, 'allaqachon bor'), r);
  await send(A, '150k');
  await click(A, 'c:ok');
  await click(A, 'set:r:2:s');
  await send(A, '100000');
  r = await click(A, 'c:ok');
  check('ulush/chegara saqlandi', JSON.stringify(await rulesNow()) === JSON.stringify([[150000, 70000], [300000, 85000], [null, 100000]]), await rulesNow());

  // 🗑 o'chirish
  await click(A, 'set:r:add');
  await send(A, '500k');
  await send(A, '95k');
  await click(A, 'c:ok');
  r = await click(A, 'set:r:2:d');
  check("o'chirish tasdig'i", has(r, "o'chirasizmi") && has(r, "✅ Ha, o'chirish"), r);
  r = await click(A, 'set:r:2:dy');
  check("o'chirildi", JSON.stringify(await rulesNow()) === JSON.stringify([[150000, 70000], [300000, 85000], [null, 100000]]) && has(r, '1. 150 000 gacha'), await rulesNow());
  r = await click(A, 'set:r:2:dy');
  const st = await conn.collection('settings').findOne();
  check("oxirgi qoidani o'chirib bo'lmaydi", st.payRules.length === 3, st.payRules);
  const res = await reports.addItems(rT._id, [item('Tahoe', 250000)], adminActor);
  const repNow = await conn.collection('daily_reports').findOne({ _id: rT._id });
  check("yangi qator yangi qoida (85k), eski qator o'zgarmadi (80k)", repNow.items[1].totalShare === 85000 && repNow.items[0].totalShare === 80000, repNow.items.map((i) => i.totalShare));

  // ── vaqtlar
  r = await click(A, 'set:t:r1');
  check("vaqt: ❌ o'rniga ⬅️ Orqaga, menyu tugmalari o'chdi", has(r, '⬅️ Orqaga') && !has(r, '❌') && has(r, 'editMessageReplyMarkup'), r);
  r = await click(A, 'set:menu');
  check('orqaga → sozlamalar', has(r, '⚙️ <b>Sozlamalar'), r);
  await click(A, 'set:t:r1');
  r = await send(A, '25:99');
  check("noto'g'ri vaqt", has(r, "Vaqt noto'g'ri"), r);
  r = await send(A, '20');
  await click(A, 'set:t:r2');
  r = await click(A, 'set:off');
  const st2 = await conn.collection('settings').findOne();
  check('1-eslatma 20:00, 2-eslatma o\'chirildi', st2.reportReminderTime === '20:00' && st2.secondReminderTime === null && has(r, "o'chirilgan"), [st2.reportReminderTime, st2.secondReminderTime]);

  // ── kategoriyalar
  r = await click(A, 'cat:l:e');
  check("kategoriyalar ro'yxati", has(r, '✅ Benzin/Gaz | 👷 xodim ham') && has(r, '🔒 faqat admin'), r);
  const jihoz = await conn.collection('categories').findOne({ name: 'Jihoz' });
  r = await click(A, `cat:w:${jihoz._id}`);
  check('Jihoz endi xodimga ham', (await conn.collection('categories').findOne({ _id: jihoz._id })).availableForEmployee === true, r);
  r = await click(A, 'cat:add:i');
  check("kategoriya nomi: ❌ o'rniga ⬅️ Orqaga", has(r, '⬅️ Orqaga') && !has(r, '❌') && has(r, 'editMessageReplyMarkup'), r);
  r = await click(A, 'cat:l:i');
  check("orqaga → kirim kategoriyalari", has(r, 'Kirim'), r);
  await click(A, 'cat:add:e');
  r = await send(A, 'Avtokimyo');
  check("yangi kategoriya qo'shildi", has(r, 'Avtokimyo'), r);
  await click(A, 'cat:add:e');
  r = await send(A, 'avtokimyo');
  check('takroriy kategoriya rad etildi', has(r, 'allaqachon bor'), r);

  // ── eslatmalar
  const rem = app.get(d('bot/reminder.service').ReminderService);
  const at = (hh, mm) => du.now().hour(hh).minute(mm).second(0);
  h.calls.length = 0;
  let jobs = await rem.run(at(19, 0));
  check('19:00 da hech narsa (1-eslatma 20:00 ga o\'tgan)', jobs.length === 0, jobs);
  jobs = await rem.run(at(20, 3));
  const sentTo = h.calls.filter((c) => c.method === 'sendMessage').map((c) => c.payload.chat_id).sort();
  // bugun: Damas — admin kiritgan (topshirilmagan) → Ali, Vali; Labo — hisobot yo'q → Sardor
  check('20:03: 1-eslatma Ali, Vali, Sardor ga', jobs.join() === 'reminder1' && sentTo.join() === [ALI, VALI, SARDOR].sort().join(), { jobs, sentTo });
  check('eslatmada tugma bor', h.calls.some((c) => JSON.stringify(c.payload.reply_markup ?? {}).includes('r:start')), null);
  jobs = await rem.run(at(20, 4));
  check('ikkinchi marta yuborilmaydi', jobs.length === 0, jobs);
  jobs = await rem.run(at(21, 5));
  check("2-eslatma o'chirilgan → yo'q", jobs.length === 0, jobs);
  h.calls.length = 0;
  jobs = await rem.run(at(22, 0));
  const summary = h.calls.find((c) => c.method === 'sendMessage' && c.payload.chat_id === A);
  check('22:00 adminga kunlik xulosa', jobs.join() === 'summary' && summary && summary.payload.text.includes('Kunlik xulosa') && summary.payload.text.includes('⏳ 2-Labo — topshirilmagan (Sardor)') && summary.payload.text.includes('📝 1-Damas — 2 ta'), summary && summary.payload.text);
  jobs = await rem.run(at(22, 30));
  check('22:30 — oynadan tashqarida', jobs.length === 0, jobs);

  // eslatma tugmasi → hisobot suhbati
  r = await click(ALI, 'r:start', undefined, 'Ali');
  check("eslatma tugmasi → hisobot oynasi", has(r, 'Qaysi kun') || has(r, 'mashina nomini yozing'), r);

  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
