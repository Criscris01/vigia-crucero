import { PAGE_URL } from './lib/core.js';
import { statusText, sailingCard, esc, staleBanner } from './render.js';
import { loadShared } from './data.js';

const $ = (id) => document.getElementById(id);

async function render() {
  $('check').disabled = true;
  try {
    const { history, offline, error } = await loadShared();
    const snapshots = history.snapshots || [];
    $('status').innerHTML = statusText(history.lastCheck, snapshots.length) + (offline ? `<br><span class="err">Sin conexión (${esc(error)}): copia guardada.</span>` : '') + staleBanner(history.checkLog);
    if (history.meta?.name) $('title').textContent = `${history.meta.name} · ${history.meta.ship}`;
    const last = [...snapshots].reverse().find((s) => s.source !== 'manual');
    $('list').innerHTML = last
      ? Object.keys(last.sailings).sort().map((d) => sailingCard(snapshots, d, history.meta)).join('')
      : '<p class="sub">Todavía no hay precios en la nube.</p>';
  } catch (e) {
    $('status').innerHTML = `<span class="err">No pude leer el historial: ${esc(e.message)}</span>`;
  } finally {
    $('check').disabled = false;
  }
}

$('site').href = PAGE_URL;
$('history').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('history.html') });
$('check').onclick = render;
chrome.runtime.sendMessage({ cmd: 'seen' });
render();
