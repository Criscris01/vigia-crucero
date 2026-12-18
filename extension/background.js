// La revisión de precios la hace la nube (GitHub Actions), que también envía los avisos por Telegram y ntfy.
// Aquí solo se sincroniza el historial compartido cada 30 minutos y se marca el ícono con ↓ si hubo una baja.
import { detectAlerts } from './lib/core.js';
import { loadShared } from './data.js';
import { staleHours } from './render.js';

async function sync() {
  try {
    const { history, settings } = await loadShared();
    if (staleHours(history.checkLog) != null) {
      // La nube lleva más de 7 h sin leer precios: marca roja en el ícono.
      await chrome.action.setBadgeBackgroundColor({ color: '#b42318' });
      await chrome.action.setBadgeText({ text: '!' });
      return;
    }
    if ((await chrome.action.getBadgeText({})) === '!') await chrome.action.setBadgeText({ text: '' });
    const snaps = history.snapshots || [];
    const last = snaps[snaps.length - 1];
    if (!last) return;
    const { seenT = 0 } = await chrome.storage.local.get('seenT');
    if (last.t > seenT && last.source !== 'manual' && detectAlerts(snaps.slice(0, -1), last, settings).length) {
      await chrome.action.setBadgeBackgroundColor({ color: '#1a7f37' });
      await chrome.action.setBadgeText({ text: '↓' });
    }
  } catch {
    // Sin conexión: se reintenta en la próxima sincronización.
  }
}

chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('sync', { delayInMinutes: 1, periodInMinutes: 30 }); sync(); });
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('sync', { delayInMinutes: 1, periodInMinutes: 30 }); sync(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'sync') sync(); });

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.cmd === 'seen') {
    Promise.all([chrome.action.setBadgeText({ text: '' }), chrome.storage.local.set({ seenT: Date.now() })]).then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
