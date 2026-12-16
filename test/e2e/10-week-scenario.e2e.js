// Haqiqiy ssenariy: 2 xodim bitta mashinada, 1 hafta. Har kuni hisobot, topshirish,
// xarajat, avans, hisobot tahriri, hafta oxirida ish haqi + chivi. Oxirida pul yo'qolmaganini tekshiradi.
const { setup, d } = require('./harness');
(async () => {
  const h = await setup();
  const { check, conn, app, send } = h;
  const du = d('common/date.util');
  const vehicles = app.get(d('modules/vehicles/vehicles.service').VehiclesService);
  const users = app.get(d('modules/users/users.service').UsersService);
  const reports = app.get(d('modules/reports/reports.service').ReportsService);
  const ledger = app.get(d('modules/ledger/ledger.service').LedgerService);
  const balances = app.get(d('modules/ledger/balance.service').BalanceService);
  const stats = app.get(d('modules/stats/stats.service').StatsService);
  const { employeeOf } = d('modules/ledger/balance.service');

  await send(111, '/start', 'Bobur');
  const admin = await conn.collection('users').findOne({ telegramId: 111 });
  const ADMIN = { id: String(admin._id), role: 'admin' };
  const damas = await vehicles.create({ name: 'Damas', plateNumber: null }, admin._id);
  const ali = await users.createEmployee({ fullName: 'Ali', phone: null, defaultVehicleId: damas._id }, admin._id);
  const vali = await users.createEmployee({ fullName: 'Vali', phone: null, defaultVehicleId: damas._id }, admin._id);
  // ikkalasi taklifni qabul qilgan (botga kirgan)
  await conn.collection('users').updateOne({ _id: ali._id }, { $set: { telegramId: 501 } });
  await conn.collection('users').updateOne({ _id: vali._id }, { $set: { telegramId: 502 } });
  const EMP = (u) => ({ id: String(u._id), role: 'employee' });
  const fuel = await conn.collection('categories').findOne({ name: 'Benzin/Gaz' });
  const chem = await conn.collection('categories').findOne({ name: 'Kimyo/Shampun' });
  const inc = await conn.collection('categories').findOne({ kind: 'income' });

  const today = du.todayKey();
  const days = Array.from({ length: 7 }, (_, i) => du.addDays(today, i - 6));
  const prices = [150000, 180000, 200000, 220000, 250000, 120000, 300000];
  let expectedWash = 0, expectedShare = 0, cashIn = 0, cars = 0;

  for (const [i, date] of days.entries()) {
    const rep = await reports.getOrCreate(damas._id, date, admin._id);
    const items = [];
    for (let k = 0; k < 3 + (i % 3); k++) {
      const price = prices[(i + k) % prices.length];
      const tip = k % 2 ? 10000 : 0;
      const paymentType = k === 2 ? 'card' : 'cash';
      items.push({ carName: `Mashina${k}`, washPrice: price, tip, paymentType });
      expectedWash += price;
      expectedShare += price <= 200000 ? 80000 : 90000;
      if (paymentType === 'cash') cashIn += price + tip;
      cars++;
    }
    const collector = i % 2 ? vali : ali;
    await reports.addItems(rep._id, items, ADMIN, { collectedBy: String(collector._id) });

    // kun oxirida yig'uvchi moyka pulini topshiradi (chivisiz), admin tasdiqlaydi
    const b = employeeOf(await balances.snapshot(), collector._id);
    const give = b.hand - b.pendingWash - (i === 3 ? 30000 : 0); // 4-kuni 30k qoldiradi
    if (give > 0) {
      const { groupId } = await ledger.handover(collector._id, { wash: give, tip: 0, method: i === 5 ? 'card' : 'cash' }, EMP(collector));
      await ledger.decideHandover(groupId, true, ADMIN);
    }
    // 4-kuni qoldirgan 30k ga benzin quyadi (o'z qo'lidan)
    if (i === 3) {
      await ledger.employeeExpense(collector._id, { categoryId: fuel._id, amount: 30000, note: 'gaz' }, EMP(collector));
      check("qo'lidan xarajatdan keyin qo'lida 0", employeeOf(await balances.snapshot(), collector._id).hand === 0, null);
      const over = await ledger.employeeExpense(collector._id, { categoryId: fuel._id, amount: 1000, note: null }, EMP(collector)).then(() => 'ok', (e) => e.userMessage);
      check("qo'lida pul yo'q — xarajat rad", String(over).includes("yetarli pul yo'q"), over);
    }
  }

  // hafta davomida
  await ledger.expense({ categoryId: chem._id, amount: 150000, method: 'cash', vehicleId: damas._id, note: null }, ADMIN);
  await ledger.income({ categoryId: inc._id, amount: 50000, method: 'cash', note: 'eski jihoz sotildi' }, ADMIN);
  await ledger.advance(ali._id, { amount: 100000, method: 'cash', note: null }, ADMIN);
  // Vali chivisini saqlashga beradi
  const vb = employeeOf(await balances.snapshot(), vali._id);
  const { groupId: tg } = await ledger.handover(vali._id, { wash: 0, tip: vb.tipInHand, method: 'cash' }, EMP(vali));
  await ledger.decideHandover(tg, true, ADMIN);

  // admin bitta mashina narxini tuzatadi (220k → 200k: ulush 90k → 80k)
  const rep3 = await conn.collection('daily_reports').findOne({ date: days[3] });
  const it = rep3.items.find((x) => x.washPrice === 220000);
  let corrected = 0;
  if (it) {
    if (it.paymentType === 'cash') corrected = 20000;
    await reports.updateItem(rep3._id, it._id, { payments: [{ method: it.paymentType, label: null, amount: 200000, inHand: it.paymentType === 'cash' }] }, ADMIN);
    expectedWash -= 20000; expectedShare -= 10000;
    if (it.paymentType === 'cash') cashIn -= 20000;
  }

  let s = await balances.snapshot();
  const a = employeeOf(s, ali._id), v = employeeOf(s, vali._id);
  check('ulushlar teng bo\'lingan', a.earned + v.earned === expectedShare && Math.abs(a.earned - v.earned) <= 1, { a: a.earned, v: v.earned, expectedShare });
  const ov = await stats.overview({ from: days[0], to: today });
  check(`statistika: ${cars} ta mashina, moyka ${expectedWash}`, ov.totals.cars === cars && ov.totals.wash === expectedWash && ov.totals.share === expectedShare, ov.totals);

  // hafta oxiri: ish haqi + chivi
  for (const u of [ali, vali]) {
    const b = employeeOf(await balances.snapshot(), u._id);
    await ledger.payout(u._id, { salary: b.owed, tip: b.tipHeldTotal, method: 'cash', note: 'haftalik' }, ADMIN);
  }
  s = await balances.snapshot();
  for (const u of [ali, vali]) {
    const b = employeeOf(s, u._id);
    check(`${u.fullName}: ish haqi qoldig'i 0, admindagi chivi 0`, b.owed === 0 && b.tipHeldTotal === 0, b);
  }
  check("hafta oxirida admindagi chivi 0 → chivisiz = kassa", s.chivi.cash === 0 && s.chivisiz.cash === s.kassa.cash, s);

  // pul yo'qolmadi: kassa naqd + xodimlar qo'li = naqd tushum + kirim − barcha naqd chiqimlar
  const L = await conn.collection('ledger').find({ deletedAt: null, status: 'confirmed' }).toArray();
  const sum = (f) => L.filter(f).reduce((x, e) => x + e.amount, 0);
  const cashOut = sum((e) => e.method === 'cash' && ['expense', 'advance', 'salary', 'tip_payout'].includes(e.type) && e.paidFrom === 'kassa');
  const fromHands = sum((e) => e.type === 'expense' && e.paidFrom === 'employee_cash');
  const cardHandover = sum((e) => e.method === 'card' && ['handover', 'tip_handover'].includes(e.type));
  let hands = 0;
  for (const b of s.employees.values()) hands += b.hand + b.tipInHand;
  const lhs = s.kassa.cash + hands;
  const rhs = cashIn + sum((e) => e.type === 'income' && e.method === 'cash') - cashOut - fromHands - cardHandover;
  check(`pul balansi saqlangan (${lhs} = ${rhs})`, lhs === rhs, { kassa: s.kassa, hands, cashIn, cashOut, fromHands, cardHandover });
  const handSum = [...s.employees.values()].reduce((x, b) => x + b.hand, 0);
  check(`hamma pul topshirilgan; tuzatilgan naqd narx (${corrected}) ortiqcha topshirilgan bo'lib ko'rinadi`, handSum === -corrected, [...s.employees.values()].map((b) => b.hand));
  if (corrected) {
    const over = [...s.employees.entries()].find(([, b]) => b.hand < 0);
    const tg = 900;
    await conn.collection('users').updateOne({ _id: new (require('../../node_modules/mongoose').Types.ObjectId)(over[0]) }, { $set: { telegramId: tg } });
    const rr = await send(tg, '👛 Mening hisobim', 'X');
    check("xodim ekranida 'ortiqcha topshirilgan' tushuntiriladi", rr.some((x) => x.includes('Ortiqcha topshirilgan: <b>20 000')), rr);
  }

  // ekranlar xatosiz ochiladi
  let r = await send(111, '💰 Kassa');
  check('kassa ekrani', r.some((x) => x.includes('Chivisiz')), r);
  r = await send(111, '📊 Statistika');
  const xls = await app.get(d('modules/stats/export.service').ExportService).build({ from: days[0], to: today });
  check('haftalik Excel', xls.length > 5000, xls.length);
  const audits = await conn.collection('audit_logs').countDocuments();
  check('barcha amallar auditda', audits > 20, audits);

  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
