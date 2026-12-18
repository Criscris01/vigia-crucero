import test from 'node:test';
import assert from 'node:assert/strict';
import { channelsFromEnv, notifyAll, telegramText } from '../watcher/notify.mjs';

// Respuesta simulada por destino: status por host (ntfy / telegram).
const fakeFetch = (calls, status = {}) => async (url, opts) => {
  calls.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
  const s = url.includes('ntfy') ? (status.ntfy ?? 200) : (status.telegram ?? 200);
  return { ok: s < 300, status: s, text: async () => (s === 429 ? '{"http":429,"error":"limit reached: daily message quota reached"}' : 'err') };
};

test('channelsFromEnv only enables configured channels', () => {
  assert.deepEqual(channelsFromEnv({}), { telegram: null, ntfy: null });
  const c = channelsFromEnv({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1', NTFY_TOPIC: 'abc' });
  assert.equal(c.telegram.chatId, '1');
  assert.equal(c.ntfy.server, 'https://ntfy.sh');
  assert.equal(c.ntfy.token, null);
});

test('notifyAll sends to ntfy and telegram with title, lines and link', async () => {
  const calls = [];
  const res = await notifyAll(channelsFromEnv({ TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '9', NTFY_TOPIC: 'topic' }), 'Título', ['a', 'b'], 'https://x/', {}, fakeFetch(calls));
  assert.deepEqual(res, { sent: ['ntfy', 'telegram'], errors: [] });
  const [ntfy, tg] = calls;
  assert.equal(ntfy.url, 'https://ntfy.sh');
  assert.deepEqual([ntfy.body.topic, ntfy.body.title, ntfy.body.message, ntfy.body.click], ['topic', 'Título', 'a\nb', 'https://x/']);
  assert.equal(ntfy.headers.authorization, undefined);
  assert.equal(tg.url, 'https://api.telegram.org/botT/sendMessage');
  assert.equal(tg.body.chat_id, '9');
  assert.match(tg.body.text, /<b>Título<\/b>\n• a\n• b/);
});

test('ntfy uses the account token when NTFY_TOKEN is set (whitespace trimmed)', async () => {
  const calls = [];
  await notifyAll(channelsFromEnv({ NTFY_TOPIC: ' topic\n', NTFY_TOKEN: 'tk_abc \n' }), 'T', ['a'], null, {}, fakeFetch(calls));
  assert.equal(calls[0].headers.authorization, 'Bearer tk_abc');
  assert.equal(calls[0].body.topic, 'topic');
});

test('when ntfy hits its daily quota, Telegram says so', async () => {
  const calls = [];
  const res = await notifyAll(channelsFromEnv({ TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '9', NTFY_TOPIC: 'topic' }), 'T', ['a'], null, {}, fakeFetch(calls, { ntfy: 429 }));
  assert.deepEqual(res.sent, ['telegram']);
  assert.match(res.errors[0], /ntfy respondió 429/);
  assert.match(calls[1].body.text, /no llegó a ntfy: se agotó su límite diario/);
});

test('notifyAll reports channel errors without throwing', async () => {
  const res = await notifyAll(channelsFromEnv({ NTFY_TOPIC: 'topic' }), 'T', ['a'], null, {}, fakeFetch([], { ntfy: 500 }));
  assert.deepEqual(res.sent, []);
  assert.match(res.errors[0], /ntfy respondió 500/);
});

test('telegramText escapes HTML', () => {
  assert.equal(telegramText('<x>', ['a & b'], null), '<b>&lt;x&gt;</b>\n• a &amp; b');
});
