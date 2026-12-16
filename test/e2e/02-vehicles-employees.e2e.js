const { setup, d } = require('./harness');
const has = (r, s) => r.some((x) => x.includes(s));
(async () => {
  const h = await setup();
  const { send, click, button, check, conn } = h;
  const A = 111, ALI = 333;
  const du = d('common/date.util');
  const today = du.todayKey();

  // ── date/text util
  check('parseDateInput 18.12', du.parseDateInput('18.12', '2026-12-15') === '2026-12-18');
  check('parseDateInput 31.02 → null', du.parseDateInput('31.02', '2026-12-15') === null);
  check('parseDateInput 5/1/27', du.parseDateInput('5/1/27', '2026-12-15') === '2027-01-05');
  const tu = d('common/text.util');
  check('normalizePhone', tu.normalizePhone('90 123-45-67') === '+998901234567' && tu.normalizePhone('+998 90 123 45 67') === '+998901234567' && tu.normalizePhone('123') === null);

  await send(A, '/start', 'Bobur');

  // ── mashina yo'q holatda xodim qo'shish
  let r = await send(A, '👷 Xodimlar');
  check("xodimlar ro'yxati bo'sh", has(r, "Hali botga kirgan xodim yo'q"), r);
  r = await click(A, 'e:add');
  check('mashinasiz xodim qo\'shib bo\'lmaydi', has(r, 'Avval kamida bitta mashina'), r);

  // ── mashina qo'shish
  r = await send(A, '🚐 Mashinalar');
  check("mashinalar ro'yxati bo'sh", has(r, "Hali mashina qo'shilmagan"), r);
  r = await click(A, 'v:add');
  check('nom so\'raldi', has(r, 'Mashina nomini kiriting'), r);
  r = await send(A, 'x');
  check('qisqa nom rad etildi', has(r, 'Kamida 2'), r);
  r = await send(A, '  1-Damas  ');
  check('raqam so\'raldi', has(r, 'Davlat raqamini'), r);
  r = await send(A, '01a 123  bc');
  check('tasdiqlash so\'raldi', has(r, 'tasdiqlaysizmi') && has(r, '01A 123 BC'), r);
  check('tasdiqlashdan oldin bazada yo\'q', !(await conn.collection('vehicles').findOne({ name: '1-Damas' })));
  r = await click(A, 'c:ok');
  check('mashina qo\'shildi + kartochka', has(r, "1-Damas</b> mashinasi qo'shildi") && has(r, '01A 123 BC'), r);
  const damas = await conn.collection('vehicles').findOne({ name: '1-Damas' });
  check('bazada: raqam normallashdi', damas?.plateNumber === '01A 123 BC', damas);

  r = await click(A, 'v:add');
  r = await send(A, '1-damas');
  check('takroriy nom rad etildi', has(r, 'allaqachon bor'), r);
  r = await send(A, '2-Labo');
  r = await click(A, 'c:skip');
  check('tasdiqlashda raqam —', has(r, 'Raqami: <b>—</b>'), r);
  r = await click(A, 'c:ok');
  check('raqamsiz mashina', has(r, "2-Labo</b> mashinasi qo'shildi") && has(r, 'kiritilmagan'), r);
  const labo = await conn.collection('vehicles').findOne({ name: '2-Labo' });

  // ── tasdiqlashda bekor qilish
  await click(A, 'v:add');
  await send(A, '3-Test');
  await click(A, 'c:skip');
  r = await click(A, 'c:cancel');
  check('tasdiqlashda ❌ → qo\'shilmadi', has(r, 'Bekor qilindi') && !(await conn.collection('vehicles').findOne({ name: '3-Test' })), r);

  // ── bekor qilish va menyuga qochish
  r = await click(A, 'v:add');
  r = await click(A, 'c:cancel');
  check('❌ bekor qilish', has(r, 'Bekor qilindi'), r);
  r = await send(A, 'salom');
  check('suhbat yopildi → menyu', has(r, 'menyudan'), r);

  // ── xodim qo'shish
  r = await click(A, 'e:add');
  check('ism so\'raldi', has(r, 'ism-familiyasini'), r);
  r = await send(A, 'Ali   Valiyev');
  r = await send(A, '12345');
  check('noto\'g\'ri telefon', has(r, "Telefon noto'g'ri"), r);
  r = await send(A, '90 123 45 67');
  check('mashina so\'raldi (2 ta tugma)', has(r, 'qaysi mashinada') && has(r, '1-Damas | 2-Labo'), r);
  r = await send(A, 'Damas');
  check('matn yozsa → tugma tanlang', has(r, 'tugmalardan birini'), r);
  r = await click(A, 'pick:' + damas._id);
  check('xodim: tasdiqlash so\'raldi', has(r, 'Yangi xodim') && has(r, 'Ali Valiyev') && has(r, '+998901234567') && has(r, 'Mashina: <b>1-Damas'), r);
  check('tasdiqlashdan oldin bazada yo\'q', !(await conn.collection('users').findOne({ fullName: 'Ali Valiyev' })));
  r = await click(A, 'c:ok');
  check('xodim qo\'shildi + havola', has(r, "Ali Valiyev</b> qo'shildi") && has(r, 'https://t.me/toza_test_bot?start=inv_') && has(r, '⏳ hali botga kirmagan'), r);
  let ali = await conn.collection('users').findOne({ fullName: 'Ali Valiyev' });
  const invMsg = h.calls.filter((c) => c.method === 'sendMessage' && String(c.payload.text).includes('?start=inv_')).pop();
  const invKb = JSON.stringify(invMsg?.payload.reply_markup ?? {});
  check('havolada 📋 nusxa va 📤 ulashish tugmalari', invKb.includes('copy_text') && invKb.includes(`inv_${ali.inviteToken}`) && invKb.includes('t.me/share/url'), invKb);
  r = await send(A, '👷 Xodimlar');
  check("ro'yxat: avval ➕, qabul qilmagan yo'q, 📨 takliflar bor", h.calls.slice(-1)[0].payload.reply_markup.inline_keyboard[0][0].callback_data === 'e:add' && !has(r, 'Ali Valiyev') && has(r, '📨 Yuborilgan takliflar (1)'), r);
  r = await click(A, 'e:pend');
  check('takliflarda Ali bor', has(r, 'Yuborilgan takliflar') && has(r, 'Ali Valiyev'), r);
  check('bazada: telefon, mashina, token', ali.phone === '+998901234567' && String(ali.defaultVehicleId) === String(damas._id) && ali.inviteToken && ali.inviteExpiresAt > new Date(), ali);

  // menyu tugmasi suhbat o'rtasida
  r = await click(A, 'e:add');
  r = await send(A, '🚐 Mashinalar');
  check("suhbat o'rtasida menyu → mashinalar ro'yxati", has(r, 'Mashinalar</b> (faol: 2, jami: 2)'), r);
  r = await send(A, 'Vali');
  check('eski suhbat davom etmaydi', has(r, 'menyudan'), r);

  // ── xodim havola orqali kiradi
  await send(ALI, `/start inv_${ali.inviteToken}`, 'Ali');
  await h.contact(ALI, '+998901234567', 'Ali');
  r = await send(ALI, 'Ali Valiyev', 'Ali');
  check('xodim kirdi', has(r, '1-Damas') && has(r, `→${A}:`), r);
  r = await send(A, '👷 Xodimlar');
  check("qabul qilgach ro'yxatda, takliflar tugmasi yo'q", has(r, 'Ali Valiyev') && !has(r, 'Yuborilgan takliflar'), r);

  // ── vaqtinchalik o'tkazish
  r = await click(A, `e:tmp:${ali._id}`);
  check("faqat boshqa mashina taklif qilinadi", has(r, '[2-Labo |') && !has(r, '1-Damas |'), r);
  r = await click(A, 'pick:' + labo._id);
  r = await click(A, h.button('Bugun'));
  r = await send(A, '99.99');
  check("noto'g'ri sana", has(r, "Sana noto'g'ri"), r);
  r = await click(A, h.button('3 kun'));
  check('tasdiqlash so\'raldi', has(r, '(3 kun)'), r);
  r = await click(A, 'c:ok');
  check("o'tkazish saqlandi + xodimga xabar", has(r, "o'tkazish saqlandi") && has(r, `→${ALI}:`) && has(r, '2-Labo</b> mashinasida ishlaysiz'), r);
  check('kartochkada bugun vaqtincha', has(r, 'Bugun: <b>2-Labo</b> (vaqtincha'), r);

  const asg = h.app.get(d('modules/vehicles/assignments.service').AssignmentsService);
  const crewLabo = await asg.crewForVehicleOnDate(labo._id, today);
  const crewDamas = await asg.crewForVehicleOnDate(damas._id, today);
  check('bugun Labo ekipajida Ali (vaqtincha)', crewLabo.length === 1 && crewLabo[0].temporary, crewLabo);
  check('bugun Damas ekipaji bo\'sh', crewDamas.length === 0, crewDamas);
  const after = du.addDays(today, 3);
  check('3 kundan keyin yana Damas', String(await asg.vehicleIdForEmployeeOnDate(ali._id, after)) === String(damas._id));

  // ustma-ust tushish
  r = await click(A, `e:tmp:${ali._id}`);
  await click(A, 'pick:' + labo._id);
  await click(A, h.button('Ertaga'));
  await click(A, h.button('Faqat shu kun'));
  r = await click(A, 'c:ok');
  check("ustma-ust o'tkazish rad etildi", has(r, 'allaqachon o\'tkazish bor'), r);

  // ── mashinani nofaol qilish (xodim bor)
  await click(A, `v:off:${damas._id}`);
  r = await click(A, `v:offy:${damas._id}`);
  check('xodimi bor mashina nofaol qilinmaydi', has(r, 'ALERT: Bu mashinaga biriktirilgan xodimlar bor'), r);

  // ── o'tkazishni bekor qilish
  const a1 = await conn.collection('vehicle_assignments').findOne({ employeeId: ali._id });
  await click(A, `a:del:${a1._id}`);
  r = await click(A, `a:dely:${a1._id}`);
  check("o'tkazish bekor qilindi + xodimga xabar", has(r, `→${ALI}:`) && has(r, 'bekor qilindi'), r);
  check('bugun yana Damas', String(await asg.vehicleIdForEmployeeOnDate(ali._id, today)) === String(damas._id));

  // ── doimiy mashinani o'zgartirish
  r = await click(A, `e:dv:${ali._id}`);
  check('mashina tanlash (joriy ✓)', has(r, '✓ 1-Damas'), r);
  r = await click(A, `e:dvs:${ali._id}:${labo._id}`);
  check('doimiy mashina o\'zgardi + xabar', has(r, `→${ALI}:`) && has(r, 'doimiy mashinangiz: <b>2-Labo'), r);

  // endi Damas bo'sh → nofaol qilish mumkin
  r = await click(A, `v:offy:${damas._id}`);
  check('bo\'sh mashina nofaol qilindi', has(r, '🚫 Nofaol'), r);
  r = await click(A, 'e:add');
  await send(A, 'Vali');
  r = await send(A, '93 111 22 33');
  check('nofaol mashina tanlovda yo\'q', !h.calls.some((c) => JSON.stringify(c.payload).includes('pick:' + damas._id)), h.calls.map((c) => c.payload.text));
  await click(A, 'pick:' + labo._id);
  await click(A, 'c:ok');

  // ── tahrir so'rovlarida ❌ o'rniga ⬅️ Orqaga, karta tugmalari olib tashlanadi
  for (const [cb, back] of [[`e:name:${ali._id}`, `e:view:${ali._id}`], [`e:phone:${ali._id}`, `e:view:${ali._id}`], [`v:name:${labo._id}`, `v:view:${labo._id}`], [`v:plate:${labo._id}`, `v:view:${labo._id}`]]) {
    r = await click(A, cb);
    const fresh = [...h.calls];
    const prompt = fresh.filter((c) => c.method === 'sendMessage').pop();
    const btns = prompt.payload.reply_markup.inline_keyboard.flat();
    check(`${cb.split(':').slice(0, 2).join(':')}: ⬅️ Orqaga bor, ❌ yo'q, karta tugmalari o'chdi`,
      btns.some((b) => b.text === '⬅️ Orqaga' && b.callback_data === back) && !btns.some((b) => b.callback_data === 'c:cancel') &&
      fresh.some((c) => c.method === 'editMessageReplyMarkup' && !c.payload.reply_markup), { btns, m: fresh.map((c) => c.method) });
    r = await click(A, back);
    check(`${cb.split(':').slice(0, 2).join(':')}: ⬅️ Orqaga → karta`, has(r, back.startsWith('e:') ? 'Doimiy mashina' : 'Raqami'), r);
  }

  // ── nomini tahrirlash (tasdiqlash bilan)
  await click(A, `e:name:${ali._id}`);
  r = await send(A, 'Ali Valiyev');
  check("bir xil ism → o'zgarmadi", has(r, "o'zgarmadi"), r);
  await click(A, `e:name:${ali._id}`);
  r = await send(A, 'Ali Karimov');
  check('ism: eski → yangi so\'raldi', has(r, 'Eski: <b>Ali Valiyev') && has(r, 'Yangi: <b>Ali Karimov'), r);
  check('tasdiqlashdan oldin o\'zgarmagan', (await conn.collection('users').findOne({ _id: ali._id })).fullName === 'Ali Valiyev');
  r = await click(A, 'c:ok');
  check('ism o\'zgardi', has(r, 'Ali Karimov') && has(r, 'Saqlandi'), r);
  // ❌ bilan bekor
  await click(A, `e:name:${ali._id}`);
  await send(A, 'Boshqa Ism');
  r = await click(A, 'c:cancel');
  check('tahrir ❌ → saqlanmadi', has(r, 'Bekor qilindi') && (await conn.collection('users').findOne({ _id: ali._id })).fullName === 'Ali Karimov', r);
  // telefon va mashina raqami
  await click(A, `e:phone:${ali._id}`);
  await click(A, 'c:skip');
  r = await click(A, 'c:ok');
  check('telefon olib tashlandi', (await conn.collection('users').findOne({ _id: ali._id })).phone === null, r);
  await click(A, `v:plate:${labo._id}`);
  r = await send(A, '01 B 777 CC');
  check('raqam: Eski — → Yangi', has(r, 'Eski: <b>—') && has(r, 'Yangi: <b>01 B 777 CC'), r);
  await click(A, 'c:ok');
  check('raqam saqlandi', (await conn.collection('vehicles').findOne({ _id: labo._id })).plateNumber === '01 B 777 CC');

  // ── yangi havola + o'chirish
  const vali = await conn.collection('users').findOne({ fullName: 'Vali' });
  const oldTok = vali.inviteToken;
  r = await click(A, `e:inv:${vali._id}`);
  const vali2 = await conn.collection('users').findOne({ _id: vali._id });
  check('yangi havola (eski bekor)', vali2.inviteToken !== oldTok && has(r, vali2.inviteToken), r);
  await click(A, `e:off:${vali._id}`);
  r = await click(A, `e:offy:${vali._id}`);
  const vali3 = await conn.collection('users').findOne({ _id: vali._id });
  check("o'chirilgan: token bekor", !vali3.isActive && vali3.inviteToken === null && has(r, "O'chirilgan"), r);
  r = await send(444, `/start inv_${vali2.inviteToken}`, 'Vali');
  check("o'chirilgan xodimning havolasi ishlamaydi", has(r, "noto'g'ri"), r);

  // ── xodim admin callbackini bosa olmaydi
  r = await click(ALI, `e:offy:${ali._id}`);
  const aliNow = await conn.collection('users').findOne({ _id: ali._id });
  check('xodim admin amalini bajara olmaydi', aliNow.isActive === true, r);

  // ── suhbat holati Mongo'da
  await click(A, 'v:add');
  const stored = await conn.collection('bot_conversations').countDocuments();
  check('suhbat holati bazada saqlanadi', stored >= 1, stored);
  await click(A, 'c:cancel');

  // ── audit
  const audits = await conn.collection('audit_logs').aggregate([{ $group: { _id: '$entity', n: { $sum: 1 } } }]).toArray();
  console.log('audit:', JSON.stringify(audits));

  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
