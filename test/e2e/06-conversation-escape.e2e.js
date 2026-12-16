// Mashina kiritish o'rtasida menyu tugmasi — saqlanmagan ro'yxat yo'qolmasligi kerak
const { setup, d } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup(); const { send, click, check, conn, app } = h;
  await send(111, '/start', 'Bobur');
  const admin = await conn.collection('users').findOne({ telegramId: 111 });
  const v = await app.get(d('modules/vehicles/vehicles.service').VehiclesService).create({ name: 'D', plateNumber: null }, admin._id);
  const u = await app.get(d('modules/users/users.service').UsersService).createEmployee({ fullName: 'Ali', phone: null, defaultVehicleId: v._id }, admin._id);
  await conn.collection('users').updateOne({ _id: u._id }, { $set: { telegramId: 333 } });
  const reports = app.get(d('modules/reports/reports.service').ReportsService);
  const today = d('common/date.util').todayKey();
  let r = await send(333, '📝 Hisobot topshirish', 'Ali');
  if (reports.employeeEditableDates().length > 1) await click(333, today);
  // 1-mashina tugallangan, 2-si kiritilmoqda
  await send(333, 'Malibu', 'Ali'); await send(333, '180000', 'Ali'); await click(333, 'cash'); await click(333, 'rep:cdone');
  r = await send(333, '👛 Mening hisobim', 'Ali');
  check('saqlanmagan mashina bor → menyu bloklandi', has(r, 'hali saqlanmagan'), r);
  await send(333, 'Nexia', 'Ali');
  r = await send(333, '👛 Mening hisobim', 'Ali');
  check("mashina o'rtasida menyu → bloklandi", has(r, 'tugallanmagan'), r);
  r = await send(333, '120000', 'Ali');
  check("suhbat davom etyapti (to'lov turi so'raldi)", has(r, 'qanday to\'landi'), r);
  r = await send(333, '📝 Hisobot topshirish', 'Ali');
  check('tugma tanlashda ham menyu bloklandi', has(r, 'tugallanmagan'), r);
  r = await send(333, '/menu', 'Ali');
  check("/menu buyrug'i esa chiqaradi", has(r, 'Asosiy menyu'), r);
  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
