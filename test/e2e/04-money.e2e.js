const { setup, d, req } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup();
  const { send, click, check, conn, app, button } = h;
  const A = 111, ALI = 333, VALI = 444, SARDOR = 555;
  const vehicles = app.get(d('modules/vehicles/vehicles.service').VehiclesService);
  const users = app.get(d('modules/users/users.service').UsersService);
  const reports = app.get(d('modules/reports/reports.service').ReportsService);
  const balances = app.get(d('modules/ledger/balance.service').BalanceService);
  const { employeeOf } = d('modules/ledger/balance.service');
  const du = d('common/date.util');

  await send(A, '/start', 'Bobur');
  const admin = await conn.collection('users').findOne({ telegramId: A });
  const damas = await vehicles.create({ name: '1-Damas', plateNumber: null }, admin._id);
  const labo = await vehicles.create({ name: '2-Labo', plateNumber: null }, admin._id);
  const mk = async (name, vid, tg) => { const u = await users.createEmployee({ fullName: name, phone: null, defaultVehicleId: vid }, admin._id); await conn.collection('users').updateOne({ _id: u._id }, { $set: { telegramId: tg } }); return u; };
  const ali = await mk('Ali', damas._id, ALI), vali = await mk('Vali', damas._id, VALI), sardor = await mk('Sardor', labo._id, SARDOR);
  const ID = (x) => String(x._id);
  const bal = async () => balances.snapshot();
  const emp = async (u) => employeeOf(await bal(), u._id);

  // bugun Damas: Ali yig'di. naqd 300k (+20k chivi naqd), karta 250k (+10k chivi karta)
  const rep = await reports.getOrCreate(damas._id, du.todayKey(), ali._id);
  await reports.addItems(rep._id, [
    { carName: 'Malibu', washPrice: 180000, tip: 20000, paymentType: 'cash' },
    { carName: 'Nexia', washPrice: 120000, tip: 0, paymentType: 'cash' },
    { carName: 'Gentra', washPrice: 250000, tip: 10000, paymentType: 'card' },
  ], { id: ID(ali), role: 'employee' });

  let s = await bal();
  let a = employeeOf(s, ali._id);
  check('boshlanish: Ali qo\'lida 300k, chivi 10k, admindagi chivi 5k (karta)', a.hand === 300000 && a.tipInHand === 10000 && a.tipHeld.card === 5000, a);
  check('kassa: karta 260k, chivi karta 10k, chivisiz karta 250k', s.kassa.card === 260000 && s.chivi.card === 10000 && s.chivisiz.card === 250000, s);
  check('ish haqi: Ali 125k', a.earned === 125000 && a.owed === 125000, a);

  // 👛
  let r = await send(ALI, '👛 Mening hisobim', 'Ali');
  check('👛 hisobim', has(r, "Qo'limdagi firma puli: <b>300 000") && has(r, 'Admindagi chivi: <b>5 000') && has(r, 'Qoldiq: 125 000'), r);

  // 💵 Ali topshiradi: 250k + chivi 10k naqd
  r = await send(ALI, '💵 Adminga pul berdim', 'Ali');
  check('topshirish: tezkor tanlov (moyka + chivi)', has(r, 'Moyka puli: <b>300 000') && has(r, 'Chivi: <b>10 000') && has(r, 'Hammasi (310 000)') && has(r, 'Faqat moyka puli (300 000)') && has(r, 'Faqat chivi (10 000)'), r);
  check("tezkor tanlovda ❌ Bekor qilish yo'q", !has(r, 'Bekor qilish'), r);
  r = await click(ALI, 'q:custom', undefined, 'Ali');
  check('boshqa summa → moyka puli so\'raladi', has(r, "Qo'lingizdagi moyka puli: <b>300 000"), r);
  r = await send(ALI, '400k', 'Ali');
  check("ko'p summa rad", has(r, "Qo'lingizda 300 000 bor"), r);
  await send(ALI, '250k', 'Ali');
  r = await click(ALI, 'amt:10000', undefined, 'Ali');
  r = await click(ALI, 'm:cash', undefined, 'Ali');
  check('tasdiqlash so\'raladi', has(r, 'moyka puli <b>250 000</b> + chivi <b>10 000</b>'), r);
  r = await click(ALI, 'c:ok', undefined, 'Ali');
  check('adminga xabar tugmalar bilan', r.some((x) => x.startsWith('sendMessage→111') && x.includes('pul topshirdi') && x.includes('✅ Oldim')), r);
  check('xodimga: kutilmoqda', has(r, 'Admin tasdiqlagach'), r);
  const groupId = (await conn.collection('ledger').findOne({ type: 'handover' })).groupId;
  a = await emp(ali);
  check('tasdiqlanmagan: qo\'lida hali 300k, pending 250k', a.hand === 300000 && a.pendingWash === 250000 && a.pendingTip === 10000, a);
  check('kassa naqd hali 0', (await bal()).kassa.cash === 0, null);

  r = await send(ALI, '💵 Adminga pul berdim', 'Ali');
  check('2-marta: faqat 50k qoldi, chivi yo\'q', has(r, '<b>50 000') , r);
  await click(ALI, 'c:cancel', undefined, 'Ali');

  r = await click(A, `h:ok:${groupId}`);
  check('admin tasdiqladi → Ali ga xabar', r.some((x) => x.startsWith(`sendMessage→${ALI}`) && x.includes('Admin qabul qildi')), r);
  r = await click(A, `h:ok:${groupId}`);
  check('ikkinchi bosish → allaqachon', has(r, 'allaqachon'), r);
  s = await bal(); a = employeeOf(s, ali._id);
  check('tasdiqdan keyin: kassa naqd 260k, chivi naqd 10k, chivisiz 250k', s.kassa.cash === 260000 && s.chivi.cash === 10000 && s.chivisiz.cash === 250000, s);
  check('Ali: qo\'lida 50k, chivi 0, admindagi 15k', a.hand === 50000 && a.tipInHand === 0 && a.tipHeldTotal === 15000, a);

  // ⛽ Ali xarajat
  const benzin = await conn.collection('categories').findOne({ name: 'Benzin/Gaz' });
  const remont = await conn.collection('categories').findOne({ name: 'Remont' });
  r = await send(ALI, '⛽ Xarajat', 'Ali');
  check('xarajat: faqat xodim kategoriyalari', has(r, 'Benzin/Gaz') && !has(r, 'Ijara'), r);
  check("xarajat: ❌ Bekor qilish yo'q", !has(r, 'Bekor qilish'), r);
  await click(ALI, `pick:${benzin._id}`, undefined, 'Ali');
  r = await send(ALI, '60k', 'Ali');
  check("qo'lidagidan ko'p xarajat rad", has(r, "faqat 50 000 bor"), r);
  await send(ALI, '30k', 'Ali');
  r = await click(ALI, 'c:skip', undefined, 'Ali');
  check('xarajat saqlandi + adminga xabar', has(r, 'Saqlandi: Benzin/Gaz — 30 000') && r.some((x) => x.startsWith('sendMessage→111') && x.includes("qo'lidagi puldan xarajat")), r);
  check("Ali qo'lida 20k", (await emp(ali)).hand === 20000, null);
  const fuel = await conn.collection('ledger').findOne({ type: 'expense', paidFrom: 'employee_cash' });
  check('xarajat mashinaga biriktirildi', String(fuel.vehicleId) === ID(damas), fuel);

  // 📤 admin xarajat — chivi himoyasi
  r = await send(A, '📤 Chiqim');
  check('chiqim menyusi', has(r, 'Xarajat') && has(r, 'Avans'), r);
  r = await click(A, 'x:exp');
  check('chivisiz summa ko\'rsatiladi', has(r, 'chivisiz): 💵 250 000 · 💳 250 000'), r);
  await click(A, `pick:${remont._id}`);
  await send(A, '255000');
  await click(A, 'm:cash');
  await click(A, `pick:${ID(damas)}`);
  r = await click(A, 'c:skip');
  check('chivi himoyasi: 255k naqd rad etildi', has(r, "Kassada yetarli pul yo'q (naqd)") && has(r, "10 000 chivisiga tegib bo'lmaydi"), r);
  await click(A, 'x:exp');
  await click(A, `pick:${remont._id}`);
  await send(A, '200000');
  await click(A, 'm:cash');
  await click(A, `pick:${ID(damas)}`);
  r = await send(A, 'moy almashtirish');
  check('200k xarajat saqlandi + kassa', has(r, 'Xarajat saqlandi: Remont — 200 000') && has(r, 'Kassa'), r);
  check('chivisiz naqd 50k', (await bal()).chivisiz.cash === 50000, null);

  // 📥 kirim (bitta kategoriya → tanlash yo'q)
  r = await send(A, '📥 Kirim');
  check('kirim: summa so\'raladi', has(r, 'Boshqa kirim'), r);
  await send(A, '100k');
  await click(A, 'm:cash');
  r = await click(A, 'c:skip');
  check('kirim saqlandi', has(r, 'Kirim saqlandi: 100 000'), r);
  const incomeId = String((await conn.collection('ledger').findOne({ type: 'income' }))._id);

  // 💸 avans Vali
  r = await click(A, `k:adv:${ID(vali)}`);
  check('avans: ish haqi qoldig\'i', has(r, "Ish haqi qoldig'i: 125 000"), r);
  await send(A, '50000');
  await click(A, 'm:cash');
  r = await click(A, 'c:skip');
  check('avans → Vali ga xabar + balans', r.some((x) => x.startsWith(`sendMessage→${VALI}`) && x.includes('avans berildi')) && has(r, 'Qoldiq: 75 000'), r);

  // 💼 ish haqi Ali: 125k + chivi 15k → chivi himoyasi (chivisiz naqd 100k)
  r = await click(A, `k:pay:${ID(ali)}`);
  check('ish haqi: qoldiq va chivi', has(r, "Ish haqi qoldig'i: <b>125 000") && has(r, 'Admindagi chivisi: <b>15 000'), r);
  await click(A, 'amt:125000');
  await click(A, 'amt:15000');
  await click(A, 'm:cash');
  r = await click(A, 'c:ok');
  check("chivisiz kassadan ko'p ish haqi rad", has(r, "Kassada yetarli pul yo'q"), r);
  await click(A, `k:pay:${ID(ali)}`);
  await send(A, '90000');
  await click(A, 'amt:15000');
  await click(A, 'm:cash');
  r = await click(A, 'c:ok');
  check('ish haqi 90k + chivi 15k berildi', r.some((x) => x.startsWith(`sendMessage→${ALI}`) && x.includes('ish haqi 90 000 + chivi 15 000')), r);
  s = await bal(); a = employeeOf(s, ali._id);
  check('Ali: qoldiq 35k, admindagi chivi 0', a.owed === 35000 && a.tipHeldTotal === 0, a);
  check('kassa: naqd 5k, chivi naqd 0', s.kassa.cash === 5000 && s.chivi.cash === 0 && s.chivisiz.cash === 5000, s);

  // karta chivisi himoyasi: Vali karta chivisi 5k → chivisiz karta 255k
  await click(A, 'x:exp');
  await click(A, `pick:${remont._id}`);
  await send(A, '256000');
  await click(A, 'm:card');
  await click(A, 'veh:none');
  r = await click(A, 'c:skip');
  check('karta: chivi himoyasi', has(r, "Kassada yetarli pul yo'q (karta)"), r);

  // yozuvlarni tahrirlash
  r = await click(A, `l:ea:${incomeId}`);
  await send(A, '50000');
  r = h.calls.map((c) => c.payload.text || '').filter(Boolean);
  check('kirimni kamaytirish rad (kassa manfiy bo\'ladi)', has(r, "Kassada yetarli pul yo'q"), r);
  const bigExp = String((await conn.collection('ledger').findOne({ type: 'expense', amount: 200000 }))._id);
  r = await click(A, `l:d:${bigExp}`);
  check("o'chirish tasdig'i", has(r, "Rostdan o'chirasizmi"), r);
  r = await click(A, `l:dy:${bigExp}`);
  check("xarajat o'chirildi", has(r, "O'chirildi") && has(r, 'Barcha yozuvlar'), r);
  check('o\'chirilgandan keyin chivisiz naqd 205k', (await bal()).chivisiz.cash === 205000, (await bal()).chivisiz);
  await click(A, `l:ea:${incomeId}`);
  r = await send(A, '50000');
  check('endi kirimni 50k ga tushirish mumkin', has(r, 'Saqlandi') && has(r, '50 000'), r);
  const audit = await conn.collection('audit_logs').findOne({ entityId: new (req('mongoose').Types.ObjectId)(incomeId), action: 'update' });
  check('auditda', audit && audit.summary.includes('100 000 → 50 000'), audit);

  // rad etish: Vali chivisini beradi (moyka puli yo'q)
  r = await send(VALI, '💵 Adminga pul berdim', 'Vali');
  check('Vali: moyka puli yo\'q → to\'g\'ridan chivi', has(r, "Qo'lingizdagi chivi: <b>10 000"), r);
  await click(VALI, 'amt:10000', undefined, 'Vali');
  await click(VALI, 'm:card', undefined, 'Vali');
  await click(VALI, 'c:ok', undefined, 'Vali');
  const g2 = (await conn.collection('ledger').findOne({ type: 'tip_handover', employeeId: vali._id })).groupId;
  r = await click(A, 'h:list');
  check('tasdiqlanmaganlar ro\'yxati', has(r, 'Vali — chivi <b>10 000</b> (💳 kartaga)'), r);
  r = await click(A, `h:no:${g2}`);
  check('rad → Vali ga xabar', r.some((x) => x.startsWith(`sendMessage→${VALI}`) && x.includes('rad etdi')), r);
  check('Vali chivisi qo\'lida qoldi', (await emp(vali)).tipInHand === 10000, null);

  // admin o'zi qabul qiladi
  r = await click(A, 'k:recv');
  check('pul bor xodimlar', has(r, 'Ali (20 000)') && has(r, 'Vali (10 000)') && !has(r, 'Sardor'), r);
  check("xodimdan pul oldim: ❌ o'rniga ⬅️ Orqaga", has(r, '⬅️ Orqaga') && !has(r, 'Bekor qilish'), r);
  check("Kassa xabaridagi tugmalar olib tashlandi", h.calls.some((c) => c.method === 'editMessageReplyMarkup' && !c.payload.reply_markup), h.calls.slice(-3).map((c) => c.method));
  r = await click(A, 'k:view');
  check('⬅️ Orqaga → Kassa', has(r, 'Kassa</b> (admindagi pul)'), r);
  r = await click(A, 'k:recv');
  await click(A, `pick:${ID(ali)}`);
  await click(A, 'amt:20000');
  await click(A, 'm:cash');
  r = await click(A, 'c:ok');
  check('darhol tasdiqlangan + Ali ga xabar', r.some((x) => x.startsWith(`sendMessage→${ALI}`) && x.includes('Admin sizdan pul oldi')) && (await emp(ali)).hand === 0, r);

  // boshlang'ich qoldiqlar
  await click(A, 'o:k:cash');
  r = await send(A, '1000000');
  check('kassa boshlang\'ich', has(r, 'Kassa: 💵 1 000 000'), r);
  await click(A, 'o:k:cash');
  await send(A, '800k');
  check('almashtiriladi (qo\'shilmaydi)', (await conn.collection('ledger').countDocuments({ type: 'opening', deletedAt: null })) === 1, null);
  await click(A, 'o:emp');
  await click(A, `pick:${ID(sardor)}`);
  await send(A, '50k');
  await send(A, '40000');
  r = await click(A, 'c:skip');
  const sb = await emp(sardor);
  check('Sardor: qo\'lida 50k, firma qarzi 40k', sb.hand === 50000 && sb.owed === 40000 && has(r, "Sardor — qo'lida 50 000 · ish haqi qarzi 40 000"), { sb, r });

  // 💰 kassa
  r = await send(A, '💰 Kassa');
  check('kassa ekrani', has(r, 'Chivisiz (firma puli)') && has(r, "Xodimlar qo'lidagi firma puli: 50 000") && has(r, 'Sardor — 50 000'), r);
  check("kassada xodim tugmalari yo'q", !h.calls.slice(-1)[0].payload.reply_markup.inline_keyboard.flat().some((b) => String(b.callback_data).startsWith('k:e:')), r);
  r = await click(A, `k:e:${ID(sardor)}`);
  check("xodim hisobi: ⬅️ Orqaga (xodim profiliga), ⬅️ Kassa yo'q", has(r, '⬅️ Orqaga') && !has(r, '⬅️ Kassa'), r);

  // xodim admin narsalariga kira olmaydi
  r = await click(ALI, `l:v:${incomeId}`, undefined, 'Ali');
  check('xodim boshqa yozuvni ko\'ra olmaydi', has(r, "Ruxsat yo'q"), r);
  r = await click(ALI, `l:dy:${incomeId}`, undefined, 'Ali');
  check("xodim o'chira olmaydi", (await conn.collection('ledger').findOne({ _id: new (req('mongoose').Types.ObjectId)(incomeId) })).deletedAt === null, r);
  r = await send(ALI, '📜 Tarixim', 'Ali');
  check('tarixim', has(r, 'Tarixim') && has(r, 'Ish haqi') && has(r, 'Benzin/Gaz'), r);
  r = await click(ALI, `l:v:${String(fuel._id)}`, undefined, 'Ali');
  check("o'z yozuvi: tahrirlash tugmasisiz", has(r, "xodim qo'lidagi puldan") && !has(r, "O'chirish"), r);

  // statistika + xulosa
  const stats = app.get(d('modules/stats/stats.service').StatsService);
  const ov = await stats.overview({ from: du.todayKey(), to: du.todayKey() });
  check('statistika: xarajat 30k (o\'chirilgan 200k yo\'q), kirim 50k, avans 50k, ish haqi 90k', ov.expenses === 30000 && ov.otherIncome === 50000 && ov.advances === 50000 && ov.salaries === 90000, { e: ov.expenses, i: ov.otherIncome, a: ov.advances, s: ov.salaries });
  const sum = await app.get(d('bot/reminder.service').ReminderService).buildSummary(du.todayKey());
  check('kunlik xulosada kassa va xodimlar qo\'lidagi pul', sum.includes("Xodimlar qo'lida: 50 000") && sum.includes('💰 Kassa:'), sum);

  // xodimni o'chirish: yopilmagan hisob haqida ogohlantirish, o'chirilgandan keyin ham ish haqi berish
  r = await click(A, `e:off:${ID(vali)}`);
  check("o'chirishda ogohlantirish", has(r, 'Hisob yopilmagan') && has(r, 'ish haqi qarz 75 000'), r);
  await click(A, `e:offy:${ID(vali)}`);
  r = await click(A, 'x:pay');
  check("o'chirilgan, hisobi ochiq xodim ro'yxatda", has(r, '🚫 Vali'), r);
  await click(A, `pick:${ID(vali)}`);
  await click(A, 'amt:75000');
  await click(A, 'amt:0');
  await click(A, 'm:cash');
  r = await click(A, 'c:ok');
  check("o'chirilgan xodimga ish haqi berildi", (await emp(vali)).owed === 0, r);

  // ── aralash to'lovlar: qo'ldagi pul va firma hisobi to'g'ri ajraladi
  const before2 = await bal(); const sb0 = employeeOf(before2, sardor._id);
  const labRep = await reports.getOrCreate(labo._id, du.todayKey(), admin._id);
  await reports.addItems(labRep._id, [{
    carName: 'Mix', tip: 10000,
    payments: [
      { method: 'cash', label: null, amount: 100000, inHand: true },
      { method: 'click', label: null, amount: 50000, inHand: false },
      { method: 'other', label: 'Uzum', amount: 20000, inHand: true },
      { method: 'other', label: "o'tkazma", amount: 30000, inHand: false },
    ],
  }], { id: String(sardor._id), role: 'employee' });
  const after2 = await bal(); const sb1 = employeeOf(after2, sardor._id);
  check("aralash: qo'lda +120k (naqd + Uzum), chivi qo'lda +10k", sb1.hand - sb0.hand === 120000 && sb1.tipInHand - sb0.tipInHand === 10000, { sb0, sb1 });
  check("aralash: firma hisobiga +80k (Click + o'tkazma)", after2.kassa.card - before2.kassa.card === 80000, { before: before2.kassa, after: after2.kassa });
  r = await click(A, `r:v:${labRep._id}`);
  check("hisobotda to'lovlar ko'rinadi", has(r, "naqd 100 000 + Click 50 000 + Uzum (qo'lda) 20 000 + o'tkazma (firmaga) 30 000"), r);

  // tezkor topshirish: hammasi
  r = await send(SARDOR, '💵 Adminga pul berdim', 'Sardor');
  r = await click(SARDOR, 'q:all', undefined, 'Sardor');
  await click(SARDOR, 'm:cash', undefined, 'Sardor');
  r = await click(SARDOR, 'c:ok', undefined, 'Sardor');
  const sb2 = await emp(sardor);
  check("q:all → hammasi topshirishga yuborildi", sb2.pendingWash === sb1.hand && sb2.pendingTip === sb1.tipInHand, sb2);

  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
