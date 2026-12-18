import { CABINS, CABIN_LABELS, seriesFor, statsFor, recommend, toCSV, niceTicks, fmtUSD, fmtSailDate } from './lib/core.js';
import { esc, fmtWhen, fmtDay, statusText, sailingCard, staleBanner } from './render.js';
import { loadShared, isExtension, nextCheckTime, ACTIONS_URL, SETTINGS_EDIT_URL } from './data.js';

const $ = (id) => document.getElementById(id);
const COLORS = ['#0b397d', '#0f8a8a', '#d9651a', '#7b3fc4', '#b42318', '#4d7c0f'];
const HOUR = 3600000; const DAY = 24 * HOUR;
let cabin = 'MAIN';
const hidden = new Set();
let state = null;

function timeTicks(t0, t1) {
  const span = t1 - t0;
  const step = span <= 2 * DAY ? 6 * HOUR : span <= 10 * DAY ? DAY : span <= 60 * DAY ? 7 * DAY : 30 * DAY;
  const fmt = span <= 2 * DAY
    ? (t) => new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric' })
    : (t) => fmtDay(t);
  const ticks = [];
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) ticks.push({ t, label: fmt(t) });
  const seen = new Set();
  const uniq = ticks.filter((k) => !seen.has(k.label) && seen.add(k.label));
  const maxLabels = ($('chart').clientWidth || 980) < 600 ? 4 : 7;
  const every = Math.ceil(uniq.length / maxLabels);
  return uniq.filter((_, i) => i % every === 0);
}

function chartSvg(snapshots, dates, cab) {
  // El tamaño sigue al ancho real del contenedor para que el texto se lea igual en celular y computador.
  const W = Math.max(300, Math.round($('chart').clientWidth || 980));
  const H = W < 600 ? 240 : 300; const L = 58; const R = 12; const T = 14; const B = 34;
  const now = Date.now();
  const manualT = new Set(snapshots.filter((s) => s.source === 'manual').map((s) => s.t));
  const series = dates.map((d) => (hidden.has(d) ? [] : seriesFor(snapshots, d, cab)));
  const pts = series.flat();
  if (!pts.length) return '<p class="sub">Sin datos para esta selección.</p>';
  const t0 = Math.min(...pts.map((p) => p.t)); const t1 = Math.max(now, t0 + HOUR);
  const ticksY = niceTicks(Math.min(...pts.map((p) => p.v)), Math.max(...pts.map((p) => p.v)));
  const v0 = ticksY[0]; const v1 = ticksY[ticksY.length - 1];
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - (v - v0) / (v1 - v0)) * (H - T - B);
  let g = '';
  for (const v of ticksY) {
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e7ee"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#5d6878">${fmtUSD(v)}</text>`;
  }
  for (const k of timeTicks(t0, t1)) {
    g += `<text x="${x(k.t)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="#5d6878">${esc(k.label)}</text>`;
  }
  series.forEach((s, i) => {
    if (!s.length) return;
    const c = COLORS[i % COLORS.length];
    // Línea escalonada: el precio se mantiene hasta el siguiente cambio y hasta hoy.
    let d = `M${x(s[0].t)},${y(s[0].v)}`;
    for (let k = 1; k < s.length; k++) d += ` H${x(s[k].t)} V${y(s[k].v)}`;
    d += ` H${x(now)}`;
    g += `<path d="${d}" fill="none" stroke="${c}" stroke-width="2.5"/>`;
    const mn = Math.min(...s.map((p) => p.v));
    g += `<line x1="${L}" x2="${W - R}" y1="${y(mn)}" y2="${y(mn)}" stroke="${c}" stroke-dasharray="3 4" opacity=".45"/>`;
    for (const p of s) {
      const manual = manualT.has(p.t);
      g += `<circle cx="${x(p.t)}" cy="${y(p.v)}" r="4" fill="${manual ? '#fff' : c}" stroke="${c}" stroke-width="2"><title>${esc(fmtSailDate(dates[i]))}: ${fmtUSD(p.v)} · ${esc(fmtWhen(p.t))}${manual ? ' (registro manual)' : ''}</title></circle>`;
    }
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Evolución del precio">${g}</svg>`;
}

function matrixHtml(snapshots, dates) {
  const now = Date.now();
  const cols = ['MAIN', ...CABINS];
  let html = `<tr><th>Salida</th>${cols.map((c) => `<th class="num">${CABIN_LABELS[c]}</th>`).join('')}</tr>`;
  for (const d of dates) {
    const rec = recommend(statsFor(snapshots, d, 'MAIN', now));
    html += `<tr><td><strong>${esc(fmtSailDate(d))}</strong><br><span class="pill ${rec.level}" title="${esc(rec.text)}">${esc(rec.label)}</span></td>`;
    for (const c of cols) {
      const st = statsFor(snapshots, d, c, now);
      const atMin = st.current != null && st.count > 1 && st.current <= st.min;
      html += `<td class="num ${atMin ? 'atmin' : ''}"><b>${fmtUSD(st.current)}</b><span class="sub">mín ${fmtUSD(st.min)}${st.minAt ? `<span class="mindate"> (${esc(fmtDay(st.minAt))})</span>` : ''}<br>máx ${fmtUSD(st.max)}</span></td>`;
    }
    html += '</tr>';
  }
  return html;
}

function logHtml(checkLog) {
  if (!checkLog?.length) return '<li>Aún no hay registro.</li>';
  return checkLog.slice().reverse().slice(0, 10).map((e) => (e.ok
    ? `<li>✓ ${esc(fmtWhen(e.t))} · ${e.changed ? 'precios cambiaron' : 'sin cambios'}${e.alerts ? ` · ${e.alerts} aviso${e.alerts === 1 ? '' : 's'}` : ''}</li>`
    : `<li class="bad">✗ ${esc(fmtWhen(e.t))} · ${esc(e.error)}</li>`)).join('');
}

function settingsHtml(settings, snapshots, dates) {
  const cabs = (settings.alertCabins || []).map((c) => CABIN_LABELS[c]).join(', ') || 'ninguna';
  const targets = dates.map((d) => {
    const t = settings.targets?.[d];
    const min = statsFor(snapshots, d, 'MAIN').min;
    return `<li>${esc(fmtSailDate(d))}: ${t ? `<b>${fmtUSD(t)}</b>` : 'sin objetivo'} <span class="sub">(mínimo visto ${fmtUSD(min)})</span></li>`;
  }).join('');
  return `<p>Avisar bajas y mínimos de: <b>${esc(cabs)}</b></p>
    <p>Precio objetivo por fecha (aviso cuando el precio principal baje de este valor):</p><ul>${targets}</ul>
    <p><a href="${SETTINGS_EDIT_URL}" target="_blank">Cambiar ajustes en GitHub ›</a>
    <span class="sub">Edita <code>alertCabins</code> (MAIN, INTERIOR, OUTSIDE, BALCONY, DELUXE) y <code>targets</code>, p. ej. <code>{"2027-03-28": 1200}</code>, y pulsa "Commit changes".</span></p>`;
}

function render() {
  const { history, settings, offline, error, fetchedAt } = state;
  const snapshots = history.snapshots || [];
  $('status').innerHTML = statusText(history.lastCheck, snapshots.length);
  $('next').textContent = `Próxima revisión en la nube: ~${fmtWhen(nextCheckTime(history.checkLog))} · actualizado aquí ${fmtWhen(fetchedAt)}`;
  $('banner').innerHTML = (offline ? `<div class="banner">Sin conexión con GitHub (${esc(error)}). Muestro la última copia guardada.</div>` : '') + staleBanner(history.checkLog);
  if (history.meta?.name) $('title').textContent = `${history.meta.name} · ${history.meta.ship}`;
  const last = [...snapshots].reverse().find((s) => s.source !== 'manual') || snapshots[snapshots.length - 1];
  const dates = last ? Object.keys(last.sailings).sort() : [];

  $('cards').innerHTML = dates.map((d) => sailingCard(snapshots, d, history.meta)).join('') || '<p class="sub">Sin datos todavía.</p>';

  $('cabsel').innerHTML = ['MAIN', ...CABINS].map((c) => `<button class="${c === cabin ? '' : 'ghost'}" data-c="${c}">${CABIN_LABELS[c]}</button>`).join('');
  $('cabsel').querySelectorAll('button').forEach((b) => { b.onclick = () => { cabin = b.dataset.c; render(); }; });
  $('chart').innerHTML = chartSvg(snapshots, dates, cabin);
  $('legend').innerHTML = dates.map((d, i) => `<button class="${hidden.has(d) ? 'off' : ''}" data-d="${d}" title="Mostrar u ocultar"><i style="background:${COLORS[i % COLORS.length]}"></i>${esc(fmtSailDate(d))}</button>`).join('')
    + '<span class="sub">· toca para ocultar/mostrar · punteada = mínimo · hueco = manual</span>';
  $('legend').querySelectorAll('button').forEach((b) => { b.onclick = () => { if (hidden.has(b.dataset.d)) hidden.delete(b.dataset.d); else hidden.add(b.dataset.d); render(); }; });

  $('table').innerHTML = matrixHtml(snapshots, dates);
  $('log').innerHTML = logHtml(history.checkLog);
  $('settingsView').innerHTML = settingsHtml(settings, snapshots, dates);
}

async function load() {
  $('reload').disabled = true;
  try {
    state = await loadShared();
    render();
  } catch (e) {
    $('status').innerHTML = `<span class="err">No pude leer el historial: ${esc(e.message)}</span>`;
  } finally {
    $('reload').disabled = false;
  }
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('runNow').href = ACTIONS_URL;
$('reload').onclick = load;
$('csv').onclick = () => state && download(`precios-crucero-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(state.history.snapshots));

// La versión anterior de la extensión guardaba su propio historial: se puede exportar para unirlo al compartido.
if (isExtension) {
  chrome.runtime.sendMessage({ cmd: 'seen' });
  chrome.storage.local.get('snapshots').then(({ snapshots }) => {
    if (!snapshots?.length) return;
    const b = document.createElement('button');
    b.className = 'ghost';
    b.textContent = 'Exportar historial anterior';
    b.title = 'Historial que esta extensión guardó antes de usar la nube';
    b.onclick = () => download('historial-extension-anterior.csv', toCSV(snapshots));
    document.querySelector('.top .btns').append(b);
  });
}

load();
setInterval(load, 15 * 60000);
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && render(), 200); });
