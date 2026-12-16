const { setup, d } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup(); const { send, contact, check, conn } = h;
  let r = await send(111, '/start', 'Bobur');
  check('admin /start → admin menyu', has(r, 'Admin paneli') && has(r, '[KB]'), r);
  r = await send(222, '/start', 'Begona');
  check("begona → ruxsat yo'q", has(r, "huquqi yo'q"), r);
  const v = await conn.collection('vehicles').insertOne({ name: '1-Damas', isActive: true });
  const e = await conn.collection('users').insertOne({ fullName: 'Ali (admin yozgan)', phone: '+998901112233', role: 'employee', telegramId: null, isActive: true, defaultVehicleId: v.insertedId });
  const noPhone = await conn.collection('users').insertOne({ fullName: 'Telefonsiz', phone: null, role: 'employee', telegramId: null, isActive: true, defaultVehicleId: v.insertedId });
  let err = null;
  try { await h.app.get(d('bot/invite-link.service').InviteLinkService).issue(noPhone.insertedId); } catch (x) { err = x; }
  check('telefonsiz xodimga havola berilmaydi', err && /telefon/.test(err.userMessage), err && err.message);
  const { link } = await h.app.get(d('bot/invite-link.service').InviteLinkService).issue(e.insertedId);
  const payload = link.split('start=')[1];
  check('havola formati', /^https:\/\/t\.me\/toza_test_bot\?start=inv_[\w-]{16}$/.test(link), link);

  // ── boshqa raqamli odam havolani ochdi
  r = await send(555, `/start ${payload}`, 'Begona');
  check('kontakt so\'raldi (reply tugma)', has(r, 'Raqamni yuborish') && has(r, '[KB]'), r);
  r = await send(555, '90 111 22 33', 'Begona');
  check('raqamni yozsa → tugmani bosing', has(r, 'Raqamni yozmang'), r);
  r = await contact(555, '+998901112233', 'Begona', 999555);
  check("boshqa odamning kontakti qabul qilinmaydi", has(r, "o'zingizning raqamingizni"), r);
  r = await contact(555, '998935554433', 'Begona');
  check('raqam mos emas → rad + adminga ogohlantirish', has(r, '→555: ❌ Bu havola boshqa telefon') && has(r, '→111: ⚠️') && has(r, 'mos kelmadi'), r);
  check("bazada bog'lanmadi", (await conn.collection('users').findOne({ _id: e.insertedId })).telegramId === null);
  r = await send(555, 'salom', 'Begona');
  check("suhbat tugadi → ruxsat yo'q", has(r, "huquqi yo'q"), r);

  // ── haqiqiy xodim
  r = await send(333, `/start ${payload}`, 'Ali');
  r = await contact(333, '998901112233', 'Ali');
  check('raqam tasdiqlandi + ism so\'raldi', has(r, 'Raqam tasdiqlandi') && has(r, 'Ism-familiyangizni'), r);
  r = await send(333, 'x', 'Ali');
  check('qisqa ism rad', has(r, 'Kamida 2'), r);
  r = await send(333, '  Ali   Valiyev ', 'Ali');
  check('xodim kirdi + adminga xabar (ism, telefon)', has(r, '→333: ✅ Xush kelibsiz, Ali Valiyev') && has(r, '→111: 👷 <b>Ali Valiyev</b>') && has(r, '+998 90 111 22 33'), r);
  const ali = await conn.collection('users').findOne({ _id: e.insertedId });
  check('bazada: telegramId, xodim kiritgan ism, token bekor', ali.telegramId === 333 && ali.fullName === 'Ali Valiyev' && ali.inviteToken === null, ali);
  r = await send(444, `/start ${payload}`, 'Boshqa');
  check('token qayta ishlamaydi', has(r, "noto'g'ri"), r);
  r = await send(333, '📥 Kirim', 'Ali');
  check('xodim admin tugmasi → menyu', has(r, 'menyudan'), r);
  r = await send(333, '💵 Adminga pul berdim', 'Ali');
  check("xodim 💵 → qo'lida pul yo'q", has(r, "topshiriladigan pul yo'q"), r);
  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
