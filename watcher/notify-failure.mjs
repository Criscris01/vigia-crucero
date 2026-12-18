// Se ejecuta cuando el proceso en GitHub falla. Es autónomo: no importa otros archivos del
// repositorio, porque puede correr aunque la descarga del código haya fallado (se baja solo este archivo).
//
// Para no alarmar por un tropiezo aislado (la siguiente ejecución, 30 min después, suele resolverlo),
// solo avisa si ya van 3,5 h sin una revisión exitosa, y luego una vez cada 6 h mientras siga así.
//
// Variables: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, NTFY_TOPIC, RUN_URL, HISTORY_URL.
// Pruebas: DRY_RUN=1 (no envía), NOW=<ms> (hora simulada), HISTORY_JSON=<texto> (en vez de descargar).

const FIRST_ALERT_MIN = 210;   // 3,5 h
const REPEAT_EVERY_MIN = 360;  // 6 h
const WINDOW_MIN = 30;         // el disparo es cada 30 min: una sola ejecución cae en cada ventana

export function shouldAlert(minutesSinceOk) {
  if (minutesSinceOk == null) return true; // sin historial legible: mejor avisar
  if (minutesSinceOk < FIRST_ALERT_MIN) return false;
  return (minutesSinceOk - FIRST_ALERT_MIN) % REPEAT_EVERY_MIN < WINDOW_MIN;
}

async function minutesSinceLastOk(now) {
  try {
    const text = process.env.HISTORY_JSON
      ?? await (await fetch(`${process.env.HISTORY_URL}?t=${now}`, { cache: 'no-store' })).text();
    const lastOk = [...(JSON.parse(text).checkLog || [])].reverse().find((e) => e.ok);
    return lastOk ? Math.floor((now - lastOk.t) / 60000) : null;
  } catch {
    return null;
  }
}

async function main() {
  const now = Number(process.env.NOW || Date.now());
  const m = await minutesSinceLastOk(now);
  console.log(`Minutos desde la última revisión exitosa: ${m ?? 'desconocido'}`);
  if (!shouldAlert(m)) { console.log('Falla aislada: la próxima ejecución reintenta. No aviso.'); return; }

  const hours = m == null ? null : Math.floor(m / 60);
  const title = hours == null ? '🚨 El vigía de crucero está fallando' : `🚨 El vigía de crucero lleva ${hours} h sin poder revisar`;
  const lines = ['Las revisiones automáticas están fallando en GitHub.', 'Abre el enlace para ver el detalle.'];
  const url = process.env.RUN_URL || 'https://github.com/Criscris01/vigia-crucero/actions';
  if (process.env.DRY_RUN) { console.log(`(simulación) ${title}`); return; }

  const sent = [];
  const clean = (v) => (v || '').trim() || null;
  const [tk, chat, topic, ntfyToken] = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'NTFY_TOPIC', 'NTFY_TOKEN'].map((k) => clean(process.env[k]));
  if (tk && chat) {
    const r = await fetch(`https://api.telegram.org/bot${tk}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: `${title}\n${lines.join('\n')}\n${url}`, disable_web_page_preview: true }),
    }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) sent.push('telegram'); else console.error(`Telegram: ${r.status}`);
  }
  if (topic) {
    const auth = ntfyToken ? { authorization: `Bearer ${ntfyToken}` } : {};
    const r = await fetch('https://ntfy.sh', {
      method: 'POST', headers: { 'content-type': 'application/json', ...auth },
      body: JSON.stringify({ topic, title, message: lines.join('\n'), priority: 5, tags: ['rotating_light'], click: url }),
    }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) sent.push('ntfy'); else console.error(`ntfy: ${r.status}`);
  }
  console.log(`Aviso de falla enviado a: ${sent.join(', ') || 'ninguno'}`);
}

// Corre solo si se ejecuta directamente (no al importarlo en las pruebas).
if (/[\\/]notify-failure\.mjs$/.test(process.argv[1] || '')) await main();
