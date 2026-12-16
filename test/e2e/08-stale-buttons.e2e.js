const { setup } = require('./harness');
(async () => {
  const h = await setup();
  await h.send(111, '/start', 'Bobur');
  await h.click(111, 'v:add');
  await h.send(111, 'Stale-Damas');
  h.calls.length = 0;
  const r = await h.click(111, 'c:skip', 12345); // boshqa (eski) xabardagi tugma
  console.log('javob:', JSON.stringify(r), 'barcha:', JSON.stringify(h.calls.map(c=>c.method)));
  const active = await h.conn.collection('bot_conversations').countDocuments();
  console.log('aktiv suhbatlar:', active);
  await h.done(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
