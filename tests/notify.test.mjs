import test from 'node:test';
import assert from 'node:assert/strict';
import { channelsFromEnv, notifyAll, telegramText } from '../watcher/notify.mjs';

const fakeFetch = (calls, status = 200) => async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return { ok: status < 300, status, text: async () => 'err' }; };

test('channelsFromEnv only enables configured channels', () => {
  assert.deepEqual(channelsFromEnv({}), { telegram: null, ntfy: null });
  const c = channelsFromEnv({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1', NTFY_TOPIC: 'abc' });
  assert.equal(c.telegram.chatId, '1');
  assert.equal(c.ntfy.server, 'https://ntfy.sh');
});

test('notifyAll sends to telegram and ntfy with title, lines and link', async () => {
  const calls = [];
  const res = await notifyAll(channelsFromEnv({ TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '9', NTFY_TOPIC: 'topic' }), 'Título', ['a', 'b'], 'https://x/', {}, fakeFetch(calls));
  assert.deepEqual(res, { sent: ['telegram', 'ntfy'], errors: [] });
  assert.equal(calls[0].url, 'https://api.telegram.org/botT/sendMessage');
  assert.equal(calls[0].body.chat_id, '9');
  assert.match(calls[0].body.text, /<b>Título<\/b>\n• a\n• b/);
  assert.equal(calls[1].url, 'https://ntfy.sh');
  assert.deepEqual([calls[1].body.topic, calls[1].body.title, calls[1].body.message, calls[1].body.click], ['topic', 'Título', 'a\nb', 'https://x/']);
});

test('notifyAll reports channel errors without throwing', async () => {
  const res = await notifyAll(channelsFromEnv({ NTFY_TOPIC: 'topic' }), 'T', ['a'], null, {}, fakeFetch([], 500));
  assert.deepEqual(res.sent, []);
  assert.match(res.errors[0], /ntfy respondió 500/);
});

test('telegramText escapes HTML', () => {
  assert.equal(telegramText('<x>', ['a & b'], null), '<b>&lt;x&gt;</b>\n• a &amp; b');
});
