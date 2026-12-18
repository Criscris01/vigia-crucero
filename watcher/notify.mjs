// Envío de avisos a Telegram y ntfy. Cada canal es opcional: si falta su configuración, se omite.

export function channelsFromEnv(rawEnv = process.env) {
  // Se quitan espacios o saltos de línea que pudieron colarse al pegar los secretos.
  const env = Object.fromEntries(Object.entries(rawEnv).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
  return {
    telegram: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID } : null,
    // NTFY_TOKEN (opcional): con cuenta, ntfy.sh cuenta el límite diario por usuario y no por la
    // dirección de internet, que en GitHub es compartida con miles de personas (error 429 del 18 dic).
    ntfy: env.NTFY_TOPIC ? { server: (env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, ''), topic: env.NTFY_TOPIC, token: env.NTFY_TOKEN || null } : null,
  };
}

/** Texto de Telegram (HTML simple). */
export function telegramText(title, lines, link) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<b>${esc(title)}</b>\n${lines.map((l) => `• ${esc(l)}`).join('\n')}${link ? `\n\n<a href="${esc(link)}">Ver historial</a>` : ''}`;
}

export async function sendTelegram(cfg, title, lines, link, fetchFn = fetch) {
  const r = await fetchFn(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: cfg.chatId, text: telegramText(title, lines, link), parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  if (!r.ok) throw new Error(`Telegram respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export async function sendNtfy(cfg, title, lines, link, { priority = 'high', tags = [] } = {}, fetchFn = fetch) {
  // Se usa el formato JSON de ntfy para que el título admita tildes y emojis.
  const r = await fetchFn(cfg.server, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) },
    body: JSON.stringify({
      topic: cfg.topic,
      title,
      message: lines.join('\n'),
      priority: { min: 1, low: 2, default: 3, high: 4, max: 5 }[priority] ?? 4,
      tags,
      ...(link ? { click: link, actions: [{ action: 'view', label: 'Ver historial', url: link }] } : {}),
    }),
  });
  if (!r.ok) throw new Error(`ntfy respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/** Envía por todos los canales configurados. Devuelve errores por canal (no lanza). */
export async function notifyAll(channels, title, lines, link, opts = {}, fetchFn = fetch) {
  const errors = [];
  const sent = [];
  // ntfy primero: si falla, el mensaje de Telegram lo dice, para que te enteres aunque ntfy esté caído.
  let ntfyNote = null;
  if (channels.ntfy) {
    try { await sendNtfy(channels.ntfy, title, lines, link, opts, fetchFn); sent.push('ntfy'); } catch (e) {
      errors.push(`ntfy: ${e.message}`);
      ntfyNote = /\b429\b/.test(e.message)
        ? '⚠️ Este aviso no llegó a ntfy: se agotó su límite diario.'
        : '⚠️ Este aviso no llegó a ntfy (falló el envío).';
    }
  }
  if (channels.telegram) {
    const tgLines = ntfyNote ? [...lines, '', ntfyNote] : lines;
    try { await sendTelegram(channels.telegram, title, tgLines, link, fetchFn); sent.push('telegram'); } catch (e) { errors.push(`telegram: ${e.message}`); }
  }
  return { sent, errors };
}
