// Umumiy test muhiti: haqiqiy BotModule providerlari + soxta Telegram API
const { createRequire } = require('module');
const P = require('path').resolve(__dirname, '../..') + '/';
const req = createRequire(P + 'package.json');
require(P + 'node_modules/reflect-metadata');
const { Module } = req('@nestjs/common');
const { NestFactory } = req('@nestjs/core');
const { Bot } = req('grammy');
const d = (p) => require(P + 'dist/' + p);

async function setup() {
  const calls = [];
  let msgId = 1000;
  const lastMsg = {};
  // soxta Telegram: client.fetch orqali (suhbat ichidagi ctx.api ham shu sozlamani oladi)
  async function fakeTelegram(method, payload) {
    if (method === 'getUpdates') { await new Promise((r) => setTimeout(r, 200)); return []; }
    calls.push({ method, payload });
    if (method === 'sendMessage') {
      const id = ++msgId; if (payload.reply_markup && payload.reply_markup.inline_keyboard) lastMsg[payload.chat_id] = id;
      return { message_id: id, date: 0, chat: { id: payload.chat_id, type: 'private' }, text: payload.text };
    }
    if (method === 'editMessageText') return { message_id: payload.message_id, date: 0, chat: { id: payload.chat_id, type: 'private' }, text: payload.text };
    return true;
  }
  const fakeFetch = async (url, init) => {
    const method = String(url).split('/').pop();
    let payload = {};
    if (init && typeof init.body === 'string') payload = JSON.parse(init.body);
    else if (init && init.body) payload = { multipart: true };
    const result = await fakeTelegram(method, payload);
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
  };
  const bot = new Bot(process.env.BOT_TOKEN, {
    botInfo: { id: 999, is_bot: true, first_name: 'Test', username: 'toza_test_bot', can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false },
    client: { fetch: fakeFetch },
  });

  const { BOT } = d('bot/bot.constants');
  const { BotModule } = d('bot/bot.module');
  const providers = Reflect.getMetadata('providers', BotModule).map((p) => (p && p.provide === BOT ? { provide: BOT, useValue: bot } : p));
  class TestModule {}
  Module({
    imports: [d('config/app-config.module').AppConfigModule, d('database/database.module').DatabaseModule, d('modules/audit/audit.module').AuditModule, d('modules/seed/seed.module').SeedModule, ...Reflect.getMetadata('imports', BotModule)],
    providers,
  })(TestModule);

  const app = await NestFactory.createApplicationContext(TestModule, { logger: ['error', 'warn'] });
  const conn = app.get(req('@nestjs/mongoose').getConnectionToken());

  let uid = 1;
  const from = (id, first) => ({ id, is_bot: false, first_name: first, username: first.toLowerCase() });
  const fmt = (c) => {
    const p = c.payload;
    const kb = p.reply_markup?.inline_keyboard ? ' [' + p.reply_markup.inline_keyboard.flat().map((b) => b.text).join(' | ') + ']' : p.reply_markup?.keyboard ? ' [KB]' : '';
    return `${c.method}→${p.chat_id ?? ''}: ${(p.text ?? '').replace(/\n/g, ' ¶ ')}${kb}`;
  };
  async function run(update) { calls.length = 0; await bot.handleUpdate(update); return calls.filter((c) => c.method !== 'answerCallbackQuery' || c.payload.text).map((c) => c.method === 'answerCallbackQuery' ? `ALERT: ${c.payload.text}` : fmt(c)); }
  const send = (id, text, first = 'User') => run({ update_id: uid++, message: { message_id: ++msgId, date: 0, chat: { id, type: 'private', first_name: first }, from: from(id, first), text, ...(text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}) } });
  /** 📱 kontakt yuborish (userId — kontakt egasi; boshqa odamniki bo'lsa farq qiladi) */
  const contact = (id, phone, first = 'User', userId = id) => run({ update_id: uid++, message: { message_id: ++msgId, date: 0, chat: { id, type: 'private', first_name: first }, from: from(id, first), contact: { phone_number: phone, first_name: first, user_id: userId } } });
  const click = (id, data, messageId = lastMsg[id], first = 'User') => run({ update_id: uid++, callback_query: { id: String(uid), from: from(id, first), chat_instance: '1', data, message: { message_id: messageId, date: 0, chat: { id, type: 'private' }, text: 'x' } } });
  /** oxirgi yuborilgan xabardagi tugmaning callback_data si (matni bo'yicha) */
  function button(textPart) {
    for (let i = calls.length - 1; i >= 0; i--) {
      const kb = calls[i].payload.reply_markup?.inline_keyboard; if (!kb) continue;
      const b = kb.flat().find((x) => x.text.includes(textPart)); if (b) return b.callback_data;
    }
    throw new Error('Tugma topilmadi: ' + textPart);
  }
  let fails = 0;
  function check(name, cond, info) { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}`); if (!cond) { fails++; console.log('      ', JSON.stringify(info, null, 1).slice(0, 1500)); } }
  return { app, conn, bot, d, send, contact, click, button, check, lastMsg, calls, done: async () => { await app.close(); console.log(fails ? `\n${fails} ta FAIL` : '\nHAMMASI OK'); return fails; } };
}
module.exports = { setup, d, req };
