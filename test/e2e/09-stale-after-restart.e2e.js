const { setup } = require('./harness');
(async () => {
  let h = await setup();
  await h.send(111, '/start', 'Bobur');
  await h.click(111, 'v:add');
  await h.send(111, 'Stale2');
  await h.app.close();
  h = await setup();
  const r = await h.click(111, 'c:skip', 12345);
  console.log('javob:', JSON.stringify(r), 'barcha:', JSON.stringify(h.calls.map(c=>c.method)));
  console.log('aktiv suhbatlar:', await h.conn.collection('bot_conversations').countDocuments());
  const r2 = await h.send(111, 'salom');
  console.log('keyingi xabar:', JSON.stringify(r2));
  await h.done(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
