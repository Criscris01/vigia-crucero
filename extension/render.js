// Partes de interfaz compartidas por la ventana emergente y la página de histórico.
import { CABINS, CABIN_LABELS, statsFor, recommend, discountPct, fmtUSD, fmtSailDate, mainPrice } from './lib/core.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtWhen(t) {
  return new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** "14–21 mar 2027" o "28 mar – 4 abr 2027". */
export function fmtRange(start, end) {
  if (!end) return fmtSailDate(start);
  const [d1, m1, y1] = fmtSailDate(start).split(' ');
  const [d2, m2, y2] = fmtSailDate(end).split(' ');
  if (y1 !== y2) return `${fmtSailDate(start)} – ${fmtSailDate(end)}`;
  if (m1 !== m2) return `${d1} ${m1} – ${d2} ${m2} ${y2}`;
  return `${d1}–${d2} ${m2} ${y2}`;
}

export function fmtDay(t) {
  return new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

export const STALE_HOURS = 7;

/** Horas desde la última revisión exitosa en la nube, o null si va al día. */
export function staleHours(checkLog, now = Date.now()) {
  const lastOk = [...(checkLog || [])].reverse().find((e) => e.ok);
  if (!lastOk) return null;
  const h = (now - lastOk.t) / 3600000;
  return h > STALE_HOURS ? Math.floor(h) : null;
}

export function staleBanner(checkLog) {
  const h = staleHours(checkLog);
  return h == null ? '' : `<div class="banner bad">⚠️ La nube no ha leído precios desde hace ${h} horas. Revisa GitHub → Actions (puede estar pausado o fallando).</div>`;
}

export function statusText(lastCheck, count) {
  if (!lastCheck) return 'Aún no hay revisiones.';
  const when = fmtWhen(lastCheck.t);
  if (!lastCheck.ok) return `<span class="err">Última revisión ${esc(when)} falló: ${esc(lastCheck.error)}</span>`;
  return `Última revisión: ${esc(when)} · ${count} cambio${count === 1 ? '' : 's'} de precio guardado${count === 1 ? '' : 's'}`;
}

export function deltaHtml(st) {
  if (st.prev == null || st.current == null) return '';
  const d = st.current - st.prev;
  const cls = d < 0 ? 'down' : 'up';
  return `<span class="delta ${cls}">${d < 0 ? '▼' : '▲'} ${fmtUSD(Math.abs(d))}</span>`;
}

export function sailingCard(snapshots, date, meta) {
  const last = snapshots[snapshots.length - 1];
  const sl = last.sailings[date];
  const st = statsFor(snapshots, date, 'MAIN', Date.now());
  const disc = discountPct(sl);
  const rec = recommend(st, disc);
  const low = mainPrice(sl.prices);
  const cabins = CABINS.map((c) => {
    const cs = statsFor(snapshots, date, c, Date.now());
    const atMin = cs.current != null && cs.count > 1 && cs.current <= cs.min;
    const note = cs.current == null ? 'agotada' : atMin ? '<span class="atmin">en mínimo</span>' : cs.count > 1 ? `mín ${fmtUSD(cs.min)}` : '&nbsp;';
    return `<div class="${sl.prices[c] === low ? 'lowest' : ''}">${CABIN_LABELS[c]}<b class="num">${fmtUSD(sl.prices[c])}</b><span class="sub">${note}</span></div>`;
  }).join('');
  const link = meta?.links?.[date];
  const end = meta?.endDates?.[date];
  return `<section class="card">
    <div class="row"><strong>${esc(fmtRange(date, end))}</strong>
      ${link ? `<a class="sub" href="${esc(link)}" target="_blank">Reservar ›</a>` : ''}</div>
    <div class="pricerow"><span class="price num">${fmtUSD(st.current)}</span>
      ${disc ? `<span class="tag" title="Descuento sobre el precio de lista de Royal Caribbean">−${Math.round(disc)}%</span>` : ''}
      ${deltaHtml(st)}</div>
    <span class="pill ${rec.level}" title="${esc(rec.text)}">${esc(rec.label)}</span>
    <div class="sub num" style="margin-top:4px">Mín. histórico ${fmtUSD(st.min)}${st.minAt ? ` · ${esc(fmtDay(st.minAt))}` : ''}</div>
    <div class="cabins">${cabins}</div>
  </section>`;
}
