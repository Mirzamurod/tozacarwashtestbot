const { setup, d, req } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup();
  const { send, click, check, conn, app } = h;
  const A = 111, ALI = 333, VALI = 444, SARDOR = 555;
  const du = d('common/date.util');
  const { Types } = require('../../node_modules/mongoose');
  const vehicles = app.get(d('modules/vehicles/vehicles.service').VehiclesService);
  const users = app.get(d('modules/users/users.service').UsersService);
  const reports = app.get(d('modules/reports/reports.service').ReportsService);

  await send(A, '/start', 'Bobur');
  const admin = await conn.collection('users').findOne({ telegramId: A });
  const damas = await vehicles.create({ name: '1-Damas', plateNumber: null }, admin._id);
  const labo = await vehicles.create({ name: '2-Labo', plateNumber: null }, admin._id);
  const mk = async (name, vid, tg) => { const u = await users.createEmployee({ fullName: name, phone: null, defaultVehicleId: vid }, admin._id); await conn.collection('users').updateOne({ _id: u._id }, { $set: { telegramId: tg } }); return u; };
  const ali = await mk('Ali', damas._id, ALI);
  const vali = await mk('Vali', damas._id, VALI);
  const sardor = await mk('Sardor', labo._id, SARDOR);
  // taklifni qabul qilmagan xodim (telegramId yo'q) — ulush unga bo'linmasligi kerak
  const kirmagan = await users.createEmployee({ fullName: 'Kirmagan', phone: '+998900000001', defaultVehicleId: damas._id }, admin._id);
  const today = du.todayKey();
  const graceAsk = reports.employeeEditableDates().length > 1;
  console.log(`(bugun ${today}, kun tanlash so'raladi: ${graceAsk})`);

  // ── Ali: 📝
  let r = await send(ALI, '📝 Hisobot topshirish', 'Ali');
  if (graceAsk) {
    check('yarim tundan keyin kun so\'raladi', has(r, 'Qaysi kun uchun'), r);
    r = await click(ALI, today);
  }
  check('hisobot oynasi: mashina nomi so\'raldi', has(r, '1-Damas') && has(r, 'mashina nomini yozing'), r);

  // ── Malibu: 150 000 naqd + 30 000 karta + 20 000 chivi
  r = await send(ALI, 'Malibu', 'Ali');
  check('summa so\'raldi', has(r, 'Malibu') && has(r, 'Summani yozing'), r);
  r = await send(ALI, 'abc', 'Ali');
  check("noto'g'ri summa", has(r, 'Summani tushunmadim'), r);
  r = await send(ALI, '150000', 'Ali');
  check("to'lov turi tugmalari, summa 150 000 ko'rinishida", has(r, '<b>150 000</b> — qanday') && has(r, '💵 Naqd | 💳 Karta | 📱 Click | 📱 Payme | 🎁 Chivi | ✍️ Boshqa'), r);
  await click(ALI, 'cash');
  await send(ALI, '30k', 'Ali');
  await click(ALI, 'card');
  await send(ALI, '20 000', 'Ali');
  r = await click(ALI, 'rep:tip');
  check('mashina kartochkasi', has(r, 'Naqd: <b>150 000') && has(r, 'Karta: <b>30 000') && has(r, 'Chivi: <b>20 000') && has(r, 'Moyka: <b>180 000') && has(r, '✅ Tayyor'), r);
  r = await click(ALI, 'rep:cdone');
  check("Malibu qo'shildi", has(r, "Malibu qo'shildi (180 000)") && has(r, 'Saqlanmagan (1 ta)') && has(r, 'naqd 150 000 + karta 30 000'), r);

  // ── Nexia: 120 000 naqd; Gentra: 250 000 karta + 10 000 chivi
  await send(ALI, 'Nexia', 'Ali'); await send(ALI, '120 000', 'Ali'); await click(ALI, 'cash'); await click(ALI, 'rep:cdone');
  await send(ALI, 'Gentra', 'Ali'); await send(ALI, '250k', 'Ali'); await click(ALI, 'card'); await send(ALI, '10k', 'Ali'); await click(ALI, 'rep:tip');
  r = await click(ALI, 'rep:cdone');
  check('taxminiy ulush (2 kishi)', has(r, 'Saqlanmagan (3 ta)') && has(r, 'ulush 250 000 (har biriga ~125 000)'), r);

  r = await send(ALI, '👛 Mening hisobim', 'Ali');
  check('saqlanmagan bor → menyuga chiqarmaydi', has(r, 'hali saqlanmagan'), r);

  // ── Boshqa turi, oxirgi summani o'chirish, mashinani o'chirish
  await send(ALI, 'Cobalt', 'Ali');
  await send(ALI, '90000', 'Ali');
  r = await click(ALI, 'other');
  check('boshqa: nomi so\'raldi', has(r, "To'lov turini yozing"), r);
  r = await send(ALI, 'Uzum', 'Ali');
  check('boshqa: pul kimda so\'raldi', has(r, 'Bu pul hozir kimda') && has(r, 'Firma hisobiga'), r);
  r = await click(ALI, 'h:0');
  check('boshqa: firmaga', has(r, 'Uzum (firmaga): <b>90 000'), r);
  r = await send(ALI, '👛 Mening hisobim', 'Ali');
  check('mashina tugallanmagan → menyuga chiqarmaydi', has(r, 'tugallanmagan'), r);
  r = await click(ALI, 'rep:pundo');
  const afterUndo = r.filter((x) => x.startsWith('sendMessage')).pop();
  check("oxirgi summa o'chdi", afterUndo.includes('Summani yozing') && !afterUndo.includes('Uzum'), r);
  r = await click(ALI, 'rep:cdrop');
  check("mashina o'chirildi, qoralama joyida", has(r, "Mashina o'chirildi") && has(r, 'Saqlanmagan (3 ta)'), r);
  await send(ALI, 'Spark', 'Ali'); await send(ALI, '50000', 'Ali'); await click(ALI, 'cash'); await click(ALI, 'rep:cdone');
  r = await click(ALI, 'rep:undo');
  const lastPrompt = r.filter((x) => x.startsWith('sendMessage')).pop();
  check('oxirgi mashina o\'chdi (3 ta)', lastPrompt.includes('Saqlanmagan (3 ta)') && !lastPrompt.includes('Spark'), r);

  r = await click(ALI, 'rep:save');
  check('tasdiqlash so\'raldi (ro\'yxat bilan)', has(r, 'Tekshiring') && has(r, 'Malibu') && has(r, 'Hisobotni topshirasizmi?') && has(r, 'Ha, topshirish'), r);
  check('tasdiqlashdan oldin saqlanmagan', !(await conn.collection('daily_reports').findOne({ vehicleId: damas._id, date: today }))?.items?.length);
  r = await click(ALI, 'rep:back');
  check('⬅️ qaytish → qoralama saqlanib qoldi', has(r, 'Saqlanmagan (3 ta)'), r);
  r = await send(ALI, '👛 Mening hisobim', 'Ali');
  check('qaytgandan keyin ham menyuga chiqarmaydi', has(r, 'hali saqlanmagan'), r);
  await click(ALI, 'rep:save');
  r = await click(ALI, 'rep:confirm');
  check('saqlandi + hisobot ko\'rinishi', has(r, 'Hisobot saqlandi') && has(r, 'Mashinalar: <b>3</b>'), r);
  check('adminga xabar', has(r, `→${A}: 📝 <b>Ali</b> hisobot topshirdi`), r);

  let rep = await conn.collection('daily_reports').findOne({ vehicleId: damas._id, date: today });
  const items = rep.items;
  check('totals (chivi doim qo\'lda)', JSON.stringify(rep.totals) === JSON.stringify({ cars: 3, washSum: 550000, tipSum: 30000, cashSum: 300000, cardSum: 280000, shareSum: 250000 }), rep.totals);
  check("to'lovlar saqlandi", items[0].payments.length === 2 && items[0].cashAmount === 150000 && items[0].tipInHand === true && items[2].cashAmount === 0, items[0]);
  check('ulush teng: Malibu 40k+40k, Gentra 45k+45k', items[0].shares.map((s) => s.amount).join() === '40000,40000' && items[2].shares.map((s) => s.amount).join() === '45000,45000', items.map((i) => i.shares));
  check('chivi teng: Malibu 10k+10k', items[0].tipShares.map((s) => s.amount).join() === '10000,10000', items[0].tipShares);
  check('collectedBy/createdBy = Ali, submittedBy = [Ali]', String(items[0].collectedBy) === String(ali._id) && rep.submittedBy.length === 1, rep.submittedBy);
  const rid = String(rep._id);
  check("botga kirmagan xodim ekipajda yo'q", !rep.crew.some((c) => String(c) === String(kirmagan._id)) && rep.crew.length === 2, rep.crew);

  // eski hisobot: ekipajda botga kirmagan xodim qolib ketgan (o'zgarishdan oldin yaratilgan)
  await conn.collection('daily_reports').updateOne({ _id: rep._id }, { $push: { crew: kirmagan._id } });

  // ── Vali qo'shadi
  r = await send(VALI, '📝 Hisobot topshirish', 'Vali');
  if (graceAsk) r = await click(VALI, today);
  check("saqlanganlar qatori/tugmasi chiqmaydi", !has(r, 'Saqlangan:') && !has(r, "Saqlanganlarni ko'rish") && has(r, 'mashina nomini yozing'), r);
  await send(VALI, 'Spark', 'Vali'); await send(VALI, '80000', 'Vali'); await click(VALI, 'cash');
  await send(VALI, '10000', 'Vali'); await click(VALI, 'rep:tip'); await click(VALI, 'rep:cdone');
  await click(VALI, 'rep:save');
  r = await click(VALI, 'rep:confirm');
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check('Vali qo\'shdi: 4 ta, ikkalasi topshirgan', rep.items.length === 4 && rep.submittedBy.length === 2, rep.submittedBy);
  check("Spark ulushi faqat 2 kishiga (botga kirmaganga emas)", rep.items[3].shares.length === 2 && !rep.items[3].shares.some((x) => String(x.employeeId) === String(kirmagan._id)), rep.items[3].shares);
  check("qatori yo'q, botga kirmagan a'zo ekipajdan chiqarildi", !rep.crew.some((c) => String(c) === String(kirmagan._id)), rep.crew);
  const iMal = String(rep.items[0]._id), iNex = String(rep.items[1]._id), iGen = String(rep.items[2]._id), iSpark = String(rep.items[3]._id);

  // ── ruxsatlar
  r = await click(ALI, `r:v:${rid}`);
  check('Ali faqat o\'z qatorlarini tahrirlaydi (✏️ 1-3, 4 yo\'q)', has(r, '✏️ 1 | ✏️ 2 | ✏️ 3 |') && !has(r, '✏️ 4'), r);
  r = await click(ALI, `r:em:${rid}:${iSpark}`);
  check("Ali Vali qatorini o'zgartira olmaydi (darhol)", has(r, "Faqat o'zingiz kiritgan") && !has(r, 'Summani yozing'), r);
  r = await click(SARDOR, `r:v:${rid}`, undefined, 'Sardor');
  check("Sardor boshqa mashina hisobotini ko'rmaydi", has(r, 'ALERT: Bu hisobot sizga tegishli emas'), r);

  // ── Ali o'z qatorini tahrirlaydi
  await click(ALI, `r:i:${rid}:${iMal}`);
  r = await click(ALI, `r:em:${rid}:${iMal}`);
  check('tahrir: hozirgi summalar ko\'rsatildi', has(r, 'Hozirgi: moyka 180 000 · chivi 20 000'), r);
  await send(ALI, '170 000', 'Ali'); await click(ALI, 'cash');
  await send(ALI, '30000', 'Ali'); await click(ALI, 'card');
  await send(ALI, '20000', 'Ali'); await click(ALI, 'rep:tip');
  r = await click(ALI, 'rep:cdone');
  check('narx o\'zgardi + adminga xabar', has(r, 'Saqlandi') && has(r, `→${A}: ✏️ <b>Ali</b> hisobotni o'zgartirdi`) && has(r, 'narx 180 000 → 200 000'), r);
  await click(ALI, `r:em:${rid}:${iNex}`);
  await send(ALI, '120000', 'Ali'); await click(ALI, 'card');
  r = await click(ALI, 'rep:cdone');
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check("to'lov kartaga o'zgardi, totals yangilandi", has(r, "to'lov naqd → karta") && rep.items[1].paymentType === 'card' && rep.items[1].cashAmount === 0 && rep.totals.cardSum === 30000 + 120000 + 250000, rep.totals);

  // ── admin kunlik ko'rinish (📋 Hisobotlar → filtr ro'yxati → kun)
  r = await send(A, '📋 Hisobotlar');
  check('📋 Hisobotlar → filtr ekrani', has(r, '✅ 7 kun') && has(r, '📎 Excel yuklab olish'), r);
  r = await click(A, `rd:${today.replace(/-/g, '')}`);
  check("admin: kun ko'rinishi", has(r, '✅ <b>1-Damas</b> — 4 ta · 650 000') && has(r, '⏳ <b>2-Labo</b> — topshirilmagan (Sardor)'), r);

  // ── admin: ulush bo'linishi
  r = await click(A, `r:s1:${rid}:${iMal}:0`);
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check('faqat Ali: ulush 80k, chivi 20k', rep.items[0].shares.length === 1 && rep.items[0].shares[0].amount === 80000 && rep.items[0].tipShares[0].amount === 20000 && rep.items[0].sharesEditedByAdmin, rep.items[0]);
  check('ekipajga xabar (Ali, Vali)', has(r, `→${ALI}: ℹ️ Admin`) && has(r, `→${VALI}: ℹ️ Admin`), r);

  await click(A, `r:sc:${rid}:${iGen}`);
  r = await send(A, '100000');
  check("qo'lda: qoldiqdan ko'p rad etildi", has(r, "ko'p bo'lishi mumkin emas"), r);
  r = await send(A, '60k');
  check('tasdiqlash: Ali 60 000, Vali 30 000', has(r, 'Ali: <b>60 000') && has(r, 'Vali: <b>30 000'), r);
  r = await click(A, 'c:ok');
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check("qo'lda bo'lish saqlandi", rep.items[2].shares.map((s) => s.amount).join() === '60000,30000', rep.items[2].shares);

  r = await click(A, `r:cs:${rid}:${iNex}:1`);
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check('pulni oldi: Vali', String(rep.items[1].collectedBy) === String(vali._id), rep.items[1]);

  // admin narxni 250k qiladi (qo'lda bo'lingan qator) → qayta teng (qatnashganlar orasida)
  await click(A, `r:em:${rid}:${iMal}`);
  await send(A, '250000'); await click(A, 'cash');
  await send(A, '20000'); await click(A, 'rep:tip'); await click(A, 'rep:cdone');
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check('narx >200k: ulush 90k, faqat Ali (qatnashgan)', rep.items[0].totalShare === 90000 && rep.items[0].shares.length === 1 && rep.items[0].shares[0].amount === 90000 && !rep.items[0].sharesEditedByAdmin, rep.items[0].shares);

  await click(A, `r:d:${rid}:${iSpark}`);
  r = await click(A, `r:dy:${rid}:${iSpark}`);
  rep = await conn.collection('daily_reports').findOne({ _id: rep._id });
  check("qator o'chirildi", rep.items.length === 3 && has(r, "4-qator o'chirildi"), r);

  const ok = rep.items.every((it) => it.shares.reduce((s, x) => s + x.amount, 0) === it.totalShare && it.tipShares.reduce((s, x) => s + x.amount, 0) === it.tip);
  check("har qatorda: ulushlar yig'indisi = ulush, chivilar = chivi", ok, rep.items);
  const sumWash = rep.items.reduce((s, i) => s + i.washPrice, 0);
  check('totals qayta hisoblangan', rep.totals.washSum === sumWash && rep.totals.cars === 3, rep.totals);

  r = await click(A, `r:h:${rid}`);
  check("o'zgarishlar tarixi", has(r, '+3 ta mashina') && has(r, "ulush bo'linishi o'zgardi") && has(r, "4-qator o'chirildi"), r);

  // ── admin Labo uchun kiritadi
  r = await click(A, `r:n:${labo._id}:${today.replace(/-/g, '')}`);
  check("bo'sh hisobot ochildi", has(r, 'Hali mashina kiritilmagan'), r);
  const labRep = await conn.collection('daily_reports').findOne({ vehicleId: labo._id, date: today });
  r = await click(A, `r:a:${labRep._id}`);
  check('bitta xodim → pulni kim oldi so\'ralmaydi', has(r, 'mashina nomini yozing'), r);
  await send(A, 'Damas'); await send(A, '100000'); await click(A, 'payme'); await click(A, 'rep:cdone');
  r = await click(A, 'rep:save');
  check('admin kiritdi + Sardorga xabar', has(r, 'Hisobot saqlandi') && has(r, `→${SARDOR}: ℹ️ Admin`), r);
  r = await click(A, `rd:${today.replace(/-/g, '')}`);
  check('📝 admin kiritgan belgisi', has(r, '📝 <b>2-Labo</b> — 1 ta'), r);

  // ── navigatsiya
  r = await click(A, `rd:${du.addDays(today, -1).replace(/-/g, '')}`);
  check('oldingi kun', has(r, du.formatDateKey(du.addDays(today, -1))), r);
  await click(A, 'rd:pick');
  r = await send(A, '01.12');
  check('sana tanlash', has(r, 'Hisobotlar · 01.12.2026'), r);
  r = await click(A, `v:hist:${damas._id}`);
  check('mashina tarixi', has(r, `${du.formatDateKey(today)} — 3 ta`), r);
  const kbOf = () => h.calls.filter((c) => c.payload && c.payload.reply_markup && c.payload.reply_markup.inline_keyboard).pop().payload.reply_markup.inline_keyboard.flat();
  const histRep = kbOf().find((b) => /^r:v:[a-f0-9]{24}:h$/.test(b.callback_data));
  check("tarixdagi hisobot tugmasi ':h' bilan", !!histRep, kbOf());
  r = await click(A, histRep.callback_data);
  check("tarixdan hisobot: ⬅️ Orqaga → tarix", kbOf().some((b) => b.text === '⬅️ Orqaga' && b.callback_data === `v:hist:${damas._id}`), kbOf());
  const itemBtn = kbOf().find((b) => /^r:i:.*:h$/.test(b.callback_data));
  r = await click(A, itemBtn.callback_data);
  check("qator → ⬅️ Orqaga → hisobot (tarix konteksti saqlanadi)", kbOf().some((b) => b.text === '⬅️ Orqaga' && b.callback_data === histRep.callback_data), kbOf());
  r = await click(A, histRep.callback_data);
  r = await click(A, `v:hist:${damas._id}`);
  check("tarix → ⬅️ Orqaga → mashina", kbOf().some((b) => b.text === '⬅️ Orqaga' && b.callback_data === `v:view:${damas._id}`), kbOf());

  // ── muddati o'tgan kun: xodim tahrirlay olmaydi
  const old = du.addDays(today, -3);
  const oldRep = await reports.getOrCreate(damas._id, old, admin._id);
  await reports.addItems(oldRep._id, [{ carName: 'Old', washPrice: 100000, tip: 0, paymentType: 'cash' }], { id: String(admin._id), role: 'admin' }, { collectedBy: String(ali._id) });
  await conn.collection('daily_reports').updateOne({ _id: oldRep._id }, { $set: { 'items.0.createdBy': ali._id } });
  const oldItem = (await conn.collection('daily_reports').findOne({ _id: oldRep._id })).items[0];
  r = await click(ALI, `r:v:${oldRep._id}`);
  check("eski hisobot: ✏️ va ➕ yo'q", !has(r, '✏️ 1') && !has(r, "Mashina qo'shish"), r);
  r = await click(ALI, `r:em:${oldRep._id}:${oldItem._id}`);
  check("eski qatorni o'zgartirish rad etildi", has(r, "Tahrirlash muddati o'tgan"), r);

  // ── bir vaqtda ikki saqlash (optimistic concurrency)
  const before = (await conn.collection('daily_reports').findOne({ _id: rep._id })).items.length;
  await Promise.all([
    reports.addItems(rid, [{ carName: 'P1', washPrice: 100000, tip: 0, paymentType: 'cash' }], { id: String(ali._id), role: 'employee' }),
    reports.addItems(rid, [{ carName: 'P2', washPrice: 100000, tip: 0, paymentType: 'cash' }], { id: String(vali._id), role: 'employee' }),
  ]);
  const after = (await conn.collection('daily_reports').findOne({ _id: rep._id }));
  check('bir vaqtda 2 ta saqlash — ikkalasi ham yozildi', after.items.length === before + 2 && after.totals.cars === before + 2, [before, after.items.length]);

  // ── eski yozuv (payments yo'q) ishga tushganda yangilanadi
  const legacyRep = await reports.getOrCreate(labo._id, du.addDays(today, -10), admin._id);
  await conn.collection('daily_reports').updateOne({ _id: legacyRep._id }, { $push: { items: { _id: new (req('mongoose').Types.ObjectId)(), carName: 'Eski', washPrice: 100000, tip: 5000, paymentType: 'card', totalShare: 80000, shares: [], tipShares: [], collectedBy: sardor._id, createdBy: admin._id } } });
  await reports.onModuleInit();
  const mig = (await conn.collection('daily_reports').findOne({ _id: legacyRep._id })).items[0];
  check("migratsiya: karta → firmaga, chivi ham firmaga", mig.payments.length === 1 && mig.payments[0].method === 'card' && mig.payments[0].inHand === false && mig.cashAmount === 0 && mig.tipInHand === false, mig);

  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
