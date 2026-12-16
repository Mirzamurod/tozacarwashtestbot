// Bot qayta ishga tushganda yarim qolgan suhbat davom etadimi?
const { setup } = require('./harness');
(async () => {
  let h = await setup();
  await h.send(111, '/start', 'Bobur');
  await h.click(111, 'v:add');
  await h.send(111, 'Restart-Damas'); // endi raqam so'ralyapti
  const promptId = h.lastMsg[111];
  await h.app.close();               // "server qayta ishga tushdi"

  h = await setup();
  await h.click(111, 'c:skip', promptId); // eski xabardagi "Raqamsiz" tugmasi
  const r = await h.click(111, 'c:ok');
  h.check('qayta ishga tushgandan keyin suhbat davom etdi', r.some((x) => x.includes("Restart-Damas</b> mashinasi qo'shildi")), r);
  process.exit((await h.done()) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
