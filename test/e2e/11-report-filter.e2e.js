// 📋 Hisobotlar filtri: davr (bugun / 7 / 30 / davr / hammasi), mashina, xodim, Excel, sahifalash
const { setup, d } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup();
  const { send, click, check, conn, app } = h;
  const A = 111, ALI = 333, SARDOR = 555;
  const du = d('common/date.util');
  const vehicles = app.get(d('modules/vehicles/vehicles.service').VehiclesService);
  const users = app.get(d('modules/users/users.service').UsersService);
  const reports = app.get(d('modules/reports/reports.service').ReportsService);

  await send(A, '/start', 'Bobur');
  const admin = await conn.collection('users').findOne({ telegramId: A });
  const adminActor = { id: String(admin._id), role: 'admin' };
  const damas = await vehicles.create({ name: '1-Damas', plateNumber: null }, admin._id);
  const labo = await vehicles.create({ name: '2-Labo', plateNumber: null }, admin._id);
  const mk = async (name, vid, tg) => {
    const u = await users.createEmployee({ fullName: name, phone: '+99890000' + tg, defaultVehicleId: vid }, admin._id);
    await conn.collection('users').updateOne({ _id: u._id }, { $set: { telegramId: tg } });
    return u;
  };
  const ali = await mk('Ali', damas._id, ALI);
  const sardor = await mk('Sardor', labo._id, SARDOR);
  // botga kirmagan xodim — xodim filtrida chiqmasligi kerak
  await users.createEmployee({ fullName: 'Kirmagan', phone: '+998901112233', defaultVehicleId: labo._id }, admin._id);

  const today = du.todayKey();
  const add = async (vid, date, items) => {
    const r = await reports.getOrCreate(vid, date, admin._id);
    await reports.addItems(r._id, items, adminActor);
  };
  const it = (carName, washPrice, tip = 0) => ({ carName, washPrice, tip, paymentType: 'cash' });
  await add(damas._id, today, [it('Cobalt', 150000)]);
  await add(damas._id, du.addDays(today, -1), [it('Malibu', 180000, 20000), it('Nexia', 120000), it('Gentra', 250000)]);
  await add(damas._id, du.addDays(today, -40), [it('Eski', 100000)]);
  // Labo: 2..26 kun oldin har kuni 1 ta (25 kun) → 30 kunlikda sahifalash
  for (let i = 2; i <= 26; i++) await add(labo._id, du.addDays(today, -i), [it(`L${i}`, 50000)]);

  const kb = () => h.calls.filter((c) => c.payload && c.payload.reply_markup && c.payload.reply_markup.inline_keyboard).pop().payload.reply_markup.inline_keyboard;
  const flat = () => kb().flat();
  const dayBtns = () => flat().filter((b) => /^rd:\d{8}$/.test(b.callback_data));

  // ── ochilish: standart 7 kun
  let r = await send(A, '📋 Hisobotlar');
  let rows = kb();
  check('1-qator: Bugun | 7 kun | 30 kun', rows[0].map((b) => b.callback_data).join() === 'rf:p:today,rf:p:7,rf:p:30', rows[0]);
  check('2-qator: Davr | Hammasi', rows[1].map((b) => b.callback_data).join() === 'rf:range,rf:p:all', rows[1]);
  check('3-qator: mashina | xodim', rows[2].map((b) => b.callback_data).join() === 'rf:vm,rf:em', rows[2]);
  check('4-qator: Excel', rows[3][0].callback_data === 'rf:x', rows[3]);
  check('standart: ✅ 7 kun', rows[0][1].text === '✅ 7 kun', rows[0]);
  // 7 kun: bugun 1 + kecha 3 + Labo 2..6 kun (5 ta) = 9 ta mashina, 7 kun
  check('7 kun: 9 ta mashina, 7 ta kun', has(r, 'Mashinalar: <b>9') && dayBtns().length === 7, { r, days: dayBtns().length });
  check('kunlar yangisi birinchi', dayBtns()[0].callback_data === `rd:${today.replace(/-/g, '')}`, dayBtns()[0]);

  // ── bugun
  r = await click(A, 'rf:p:today');
  check('bugun: 1 ta, 150 000', has(r, 'Mashinalar: <b>1') && has(r, 'Moyka: <b>150 000') && dayBtns().length === 1 && flat().some((b) => b.text === '✅ Bugun'), r);

  // ── 30 kun: 28 kun → 2 sahifa (20 + 8)
  r = await click(A, 'rf:p:30');
  check('30 kun: 1-sahifada 20 kun + sahifalash', dayBtns().length === 20 && flat().some((b) => b.text === '1/2') && flat().some((b) => b.callback_data === 'rf:pg:1'), { n: dayBtns().length, r });
  r = await click(A, 'rf:pg:1');
  check('2-sahifa: 7 kun, ⬅️ bor', dayBtns().length === 7 && flat().some((b) => b.callback_data === 'rf:pg:0') && flat().some((b) => b.text === '2/2'), { n: dayBtns().length });

  // ── hammasi: 40 kun oldingi ham kiradi
  r = await click(A, 'rf:p:all');
  check('hammasi: 30 ta mashina (40 kun oldingi ham)', has(r, 'Mashinalar: <b>30') && has(r, 'Hammasi ·'), r);

  // ── mashina filtri
  r = await click(A, 'rf:vm');
  check('mashina tanlovi + ⬅️ Orqaga', has(r, 'Qaysi mashina') && flat().some((b) => b.callback_data === `rf:v:${damas._id}`) && flat().some((b) => b.text === '⬅️ Orqaga'), r);
  r = await click(A, `rf:v:${damas._id}`);
  check('Damas: 5 ta mashina', has(r, 'Mashina: <b>1-Damas') && has(r, 'Mashinalar: <b>5') && flat().some((b) => b.text === '🚐 1-Damas'), r);

  // ── xodim filtri (mashina: hammasi)
  await click(A, 'rf:vm');
  await click(A, 'rf:v:all');
  r = await click(A, 'rf:em');
  check("xodim tanlovi: faqat botga kirganlar", flat().some((b) => b.callback_data === `rf:e:${sardor._id}`) && !has(r, 'Kirmagan'), r);
  r = await click(A, `rf:e:${sardor._id}`);
  check('Sardor: 25 ta (Labo), ulushi ko\'rsatiladi', has(r, 'Xodim: <b>Sardor') && has(r, 'Mashinalar: <b>25') && has(r, 'Sardor: ulush <b>2 000 000'), r);
  await click(A, 'rf:em');
  await click(A, 'rf:e:all');

  // ── Excel
  h.calls.length = 0;
  await click(A, 'rf:x');
  check('Excel yuborildi', h.calls.some((c) => c.method === 'sendDocument'), h.calls.map((c) => c.method));

  // ── ixtiyoriy davr
  r = await click(A, 'rf:range');
  check("davr: ⬅️ Orqaga bor, ❌ yo'q", has(r, 'Qaysi sanadan') && flat().some((b) => b.text === '⬅️ Orqaga' && b.callback_data === 'rf:show') && !flat().some((b) => b.callback_data === 'c:cancel'), r);
  const from = du.addDays(today, -3);
  await send(A, du.formatDateKey(from));
  r = await click(A, 'd:' + today);
  check('davr: 4 kun, ✅ belgisi', dayBtns().length === 4 && flat().some((b) => b.text === `✅ ${du.formatDateShort(from)}–${du.formatDateShort(today)}`), { r, n: dayBtns().length });
  const st = (await conn.collection('users').findOne({ _id: admin._id })).reportFilter;
  check('filtr bazada saqlandi', st.preset === 'range' && st.from === from && st.to === today, st);

  // ── kun → ⬅️ Orqaga → ro'yxat
  r = await click(A, `rd:${today.replace(/-/g, '')}`);
  check("kun ko'rinishida ⬅️ Orqaga → ro'yxat", flat().some((b) => b.text === '⬅️ Orqaga' && b.callback_data === 'rf:show'), r);
  r = await click(A, 'rf:show');
  check('ro\'yxatga qaytdi (filtr saqlangan)', has(r, 'Hisobotlar') && dayBtns().length === 4, r);

  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
